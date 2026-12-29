import { createPrivateKey, X509Certificate } from 'node:crypto'
import { badRequest } from '../../core/validation.ts'

const BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g

/** Vérifie qu'une chaîne et sa clé vont ensemble, couvrent le domaine et ne sont pas périmées. */
export function parseCertificate(chain: unknown, key: unknown, hostname: string) {
  const blocks = String(chain ?? '').match(BLOCK) ?? badRequest('Certificat au format PEM attendu')
  let leaf!: X509Certificate
  let matches = false
  try {
    leaf = new X509Certificate(blocks[0]!)
  } catch {
    badRequest('Certificat illisible')
  }
  try {
    matches = leaf.checkPrivateKey(createPrivateKey(String(key ?? '')))
  } catch {
    badRequest('Clé privée illisible ou protégée par un mot de passe')
  }
  if (!matches) badRequest('La clé ne correspond pas au certificat')
  if (!leaf.checkHost(hostname)) badRequest(`Ce certificat ne couvre pas ${hostname}`)
  const expires = new Date(leaf.validTo)
  if (expires.getTime() < Date.now()) badRequest('Ce certificat est périmé')
  return { chain: blocks.join('\n') + '\n', key: String(key), expires }
}
