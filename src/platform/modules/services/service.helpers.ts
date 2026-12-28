import { encrypt } from '../../core/crypto.ts'
import { queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'

export const encryptJson = (value: object) => (Object.keys(value).length ? encrypt(JSON.stringify(value)) : null)

export const getServerId = async (service: Row) =>
  (await queryOne('SELECT server_id FROM projects WHERE id = $1', [service.project_id]))!.server_id as string

export const assertNoActiveDeployment = async (serviceId: string) => {
  if (await queryOne("SELECT 1 FROM deployments WHERE service_id = $1 AND status IN ('building','deploying')", [serviceId]))
    throw new HttpError(409, 'Un déploiement est en cours : l’annuler ou attendre la fin')
}
