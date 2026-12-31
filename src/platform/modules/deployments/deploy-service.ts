import { type Row } from '../../core/database.ts'
import { syncCompose } from '../services/compose.repository.ts'
import { enqueueDeployment } from './deployment.service.ts'

/** Met en ligne la dernière version : un fichier Compose suivi dans un dépôt est relu d'abord. */
export const deployService = async (service: Row, trigger: string, options: { ref?: string } = {}): Promise<Row> =>
  enqueueDeployment(await syncCompose(service, options.ref), trigger, options)
