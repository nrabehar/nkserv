// Suppression d'un service : conteneurs et fichiers chez l'agent, puis lignes en base.
import { queryMany, type Row, transaction } from '../../core/database.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { getServerId } from './service.helpers.ts'

export async function destroyService(service: Row): Promise<void> {
  // Les aperçus partent avec leur service d'origine.
  for (const preview of await queryMany('SELECT * FROM services WHERE preview_of = $1', [service.id]))
    await destroyService(preview)
  const volumes = await queryMany('SELECT id FROM volumes WHERE service_id = $1', [service.id])
  const images = await queryMany(
    `SELECT DISTINCT i FROM deployments, jsonb_array_elements_text(jsonb_build_array(snapshot->>'image') || coalesce(snapshot->'extra', '[]')) AS i
     WHERE service_id = $1 AND image_kept`,
    [service.id],
  )
  const backups = await queryMany('SELECT id FROM backups WHERE service_id = $1', [service.id])
  const serverId = await getServerId(service)
  // Arrêté avant de toucher aux conteneurs : le rapprochement ne le relance pas entre-temps.
  await queryMany("UPDATE services SET desired = 'stopped' WHERE id = $1", [service.id])
  await askAgent(serverId, 'removeService', {
    serviceId: service.id,
    volumes: volumes.map((v) => v.id),
    images: images.map((i) => i.i),
  })
  for (const backup of backups) await askAgent(serverId, 'removeBackup', { backupId: backup.id })
  await transaction(async (db) => {
    for (const table of ['backups', 'volumes']) await db.query(`DELETE FROM ${table} WHERE service_id = $1`, [service.id])
    await db.query('DELETE FROM services WHERE id = $1', [service.id])
  })
}
