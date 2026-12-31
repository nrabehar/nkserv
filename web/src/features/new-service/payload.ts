import { randomSecret } from '@/lib/suggest'
import type { CreateRequest } from './create-service.ts'

/** Ce que le serveur reçoit : le type, plus ce que le modèle choisi impose. */
export function payload({ type, template }: CreateRequest, engine = '', version = '') {
  if (template?.kind === 'compose')
    // Un seul mot de passe par pile : ses services doivent s'accorder.
    return { kind: 'compose', compose: template.text.replaceAll('__SECRET__', randomSecret()) }
  if (template?.kind === 'image') {
    const { image, port, memoryMb, volume } = template
    return { kind: 'image', image, port, memoryMb, cpu: 0.25, volumes: volume ? [{ name: 'data', path: volume }] : [] }
  }
  if (type === 'database' || template?.kind === 'database') return { kind: 'database', engine, version, cpu: 0.25, memoryMb: 256 }
  return type === 'compose' ? { kind: 'compose' } : { kind: 'git', cpu: 0.25, memoryMb: 256 }
}

/** Rien ne manque à un modèle ni à une base : ils démarrent aussitôt, et un site a déjà son adresse. */
export const isReady = ({ type, template }: CreateRequest) => type === 'database' || !!template
