import { dockerApi, withQuery } from '../docker/client.ts'

export async function cleanupBuilds() {
  for (const container of await dockerApi<any[]>(
    'GET',
    withQuery('/containers/json', { all: true, filters: { label: ['nkserv.build'] } }),
  ))
    await dockerApi('DELETE', `/containers/${container.Id}?force=1&v=1`).catch(() => {})
}
