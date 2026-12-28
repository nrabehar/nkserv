import { queryMany } from '../../core/database.ts'
import { notify } from '../notifications/notifications.service.ts'
import { askAgent, isServerOnline } from '../servers/agent-hub.ts'

type VolumeUsage = { id: string; usedMb: number }

/** Relève la taille des volumes et arrête un service qui dépasse la sienne. */
export async function checkVolumes() {
  for (const server of await queryMany('SELECT id FROM servers')) {
    if (!isServerOnline(server.id)) continue
    for (const usage of await askAgent<VolumeUsage[]>(server.id, 'volumeUsage', {})) await checkVolume(usage)
  }
}

async function checkVolume({ id, usedMb }: VolumeUsage) {
  const [volume] = await queryMany(
    `UPDATE volumes v SET used_mb = $2 FROM services s
     WHERE v.id = $1 AND s.id = v.service_id RETURNING v.*, s.name AS service, s.desired`,
    [id, usedMb],
  )
  if (!volume || volume.used_mb <= volume.size_mb || volume.desired !== 'running') return
  await queryMany("UPDATE services SET desired = 'stopped' WHERE id = $1", [volume.service_id])
  const message = `« ${volume.service} » arrêté : le volume ${volume.name} dépasse ${volume.size_mb} Mo.`
  await notify(volume.user_id, `volume:${volume.id}:${Date.now()}`, message)
}
