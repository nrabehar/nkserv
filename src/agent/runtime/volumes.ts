import { dockerApi, ignoreMissing } from '../docker/client.ts'
import { volumeName } from './names.ts'

export const storageFeatures = { volumeQuota: false }

export async function ensureVolume(id: string, sizeMb: number, labels: Record<string, string>) {
  if (await dockerApi('GET', `/volumes/${volumeName(id)}`).catch(ignoreMissing)) return
  try {
    await dockerApi('POST', '/volumes/create', { Name: volumeName(id), Labels: labels, DriverOpts: { size: `${sizeMb}m` } })
    storageFeatures.volumeQuota = true
  } catch (error) {
    if (!/quota/i.test((error as Error).message)) throw error
    storageFeatures.volumeQuota = false
    await dockerApi('POST', '/volumes/create', { Name: volumeName(id), Labels: labels })
  }
}

export async function volumeUsage(): Promise<{ id: string; usedMb: number }[]> {
  const usage = await dockerApi('GET', '/system/df?type=volume')
  return (usage.Volumes ?? [])
    .filter((v: any) => v.Name.startsWith('nk-v-') && v.UsageData?.Size >= 0)
    .map((v: any) => ({ id: v.Name.slice(5), usedMb: Math.ceil(v.UsageData.Size / 1048576) }))
}
