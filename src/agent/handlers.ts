// Liste fermée des opérations que la plateforme peut demander.
import { readRepository } from './build/repository.ts'
import { send } from './connection.ts'
import { createBackup, removeBackup, restoreBackup, uploadBackup } from './runtime/backups.ts'
import {
  dokployArchive,
  dokployCertificates,
  dokployCopyDatabase,
  dokployCopyVolume,
  dokployKeepImage,
  dokployMeasure,
  dokployRead,
  dokployRemove,
  dokployStart,
  dokployState,
  dokployStop,
} from './runtime/dokploy.ts'
import { importChunk, importDatabase } from './runtime/database-import.ts'
import { removeNetwork, removeService, restartService, setMemory, setServiceRunning } from './runtime/containers.ts'
import { applyLimits, cancelDeploy, deploy, finishDeploy, removeDeployment } from './runtime/deploy.ts'
import { accessLog, cleanup, diskUsage, listInventory, restartProxy } from './runtime/inventory.ts'
import { followLogs } from './runtime/logs.ts'
import { configureProxy } from './runtime/proxy-settings.ts'
import { runTask } from './runtime/tasks.ts'
import { openTerminal } from './runtime/terminal.ts'
import { backupVolume, importVolume, restoreVolume } from './runtime/volume-backups.ts'
import { volumeUsage } from './runtime/volumes.ts'

export type StreamInput = { data?: string; cols?: number; rows?: number }
export type Stream = { input?: (data: StreamInput) => void; stop: () => void }
type Context = { id: string; emit: (data: unknown) => void }

const streams = new Map<string, Stream>()

async function streamLogs(params: Parameters<typeof followLogs>[0], { id, emit }: Context) {
  const abort = new AbortController()
  streams.set(id, { stop: () => abort.abort() })
  try {
    await followLogs(params, (line) => emit({ line }), abort.signal)
  } finally {
    streams.delete(id)
  }
}

async function streamTerminal(params: Parameters<typeof openTerminal>[0], { id, emit }: Context) {
  const { stream, closed } = await openTerminal(params, (data) => emit({ data }))
  streams.set(id, stream)
  emit({ ready: true })
  await closed
  streams.delete(id)
}

const operations: Record<string, (params: any, context: Context) => Promise<unknown>> = {
  configureProxy,
  deploy: (params, { emit }) => deploy(params, emit),
  cancel: async (params) => cancelDeploy(params.deploymentId),
  finish: finishDeploy,
  setRunning: setServiceRunning,
  setMemory,
  restart: restartService,
  removeService,
  removeDeployment,
  removeNetwork,
  applyLimits,
  volumeUsage,
  backup: (params) => (params.volumeId ? backupVolume(params) : createBackup(params)),
  restore: (params) => (params.volumeId ? restoreVolume(params) : restoreBackup(params)),
  removeBackup,
  uploadBackup,
  importChunk,
  importDatabase,
  importVolume,
  runTask,
  readRepository,
  containers: listInventory,
  accessLog,
  diskUsage,
  cleanup,
  restartProxy,
  logs: streamLogs,
  terminal: streamTerminal,
  dokployState,
  dokployRead: (params, { emit }) => dokployRead(params, emit),
  dokployMeasure,
  dokployCopyVolume,
  dokployCopyDatabase,
  dokployKeepImage,
  dokployCertificates,
  dokployArchive,
  dokployStop,
  dokployStart,
  dokployRemove,
  stopStream: async (params) => streams.get(params.id)?.stop(),
}

export async function handle(id: string, method: string, params: any): Promise<unknown> {
  const operation = Object.hasOwn(operations, method) ? operations[method] : undefined
  if (!operation) throw new Error('Opération inconnue')
  return operation(params, { id, emit: (data) => send({ t: 'event', id, data }) })
}

export const input = (id: string, data: unknown) => streams.get(id)?.input?.(data as StreamInput)
export const stopAllStreams = () => {
  for (const stream of streams.values()) stream.stop()
}
