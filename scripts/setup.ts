// Crée .env avec des secrets aléatoires. Ne remplace jamais un fichier existant.
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'

if (existsSync('.env')) {
  console.log('.env existe déjà, rien à faire.')
  process.exit(0)
}
const secret = () => randomBytes(32).toString('hex')
const db = secret()
writeFileSync(
  '.env',
  `NKSERV_DB_PASSWORD=${db}
DATABASE_URL=postgres://nkserv:${db}@127.0.0.1:5444/nkserv
NKSERV_MASTER_KEY=${secret()}
NKSERV_PROXY_TOKEN=${secret()}
NKSERV_AGENT_TOKEN=${secret()}
NKSERV_HOST=127.0.0.1
NKSERV_PORT=4000
NKSERV_PUBLIC_URL=http://localhost:4000
NKSERV_APPS_DOMAIN=apps.localhost
NKSERV_PROXY_PORT=8088
`,
  { mode: 0o600 },
)
console.log('.env créé.')
