import { readFileSync } from 'node:fs'

export const packageInfo: { version: string; repository: string } = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
)

export const VERSION = packageInfo.version
