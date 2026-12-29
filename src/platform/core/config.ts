import { packageInfo } from './version.ts'

const need = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`Variable ${name} manquante : lancer « npm run setup »`)
  return value
}

const key = need('NKSERV_MASTER_KEY')

if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('NKSERV_MASTER_KEY doit contenir 64 caractères hexadécimaux')

export const config = {
  databaseUrl: need('DATABASE_URL'),
  masterKey: Buffer.from(key, 'hex'),
  proxyToken: need('NKSERV_PROXY_TOKEN'),
  host: process.env.NKSERV_HOST ?? '127.0.0.1',
  port: Number(process.env.NKSERV_PORT ?? 4000),
  publicUrl: need('NKSERV_PUBLIC_URL').replace(/\/$/, ''),
  appsDomain: need('NKSERV_APPS_DOMAIN'),
  proxyPort: Number(process.env.NKSERV_PROXY_PORT ?? 80),
  acme: process.env.NKSERV_ACME === '1',
  /** Traefik publie aussi l'interface, avec son certificat : pas d'autre proxy à installer. */
  proxyPlatform: process.env.NKSERV_PROXY_PLATFORM === '1',
  // Seul un proxy voisin est cru : joint directement depuis internet, un client ne peut pas maquiller son adresse.
  trustProxy: process.env.NKSERV_TRUST_PROXY === '1' ? ['loopback', 'uniquelocal'] : false,
  /** Adresse publique du serveur, relevée à l'installation : ce que les enregistrements DNS doivent donner. */
  serverIp: process.env.NKSERV_SERVER_IP,
  /** Code affiché par l'installation : sans lui, personne ne peut créer le premier compte. */
  setupCode: process.env.NKSERV_SETUP_CODE,
  globalBuilds: Number(process.env.NKSERV_GLOBAL_BUILDS ?? 2),
  /** Connexion avec GitHub. `url` sert à GitHub Enterprise et aux essais. */
  github: {
    clientId: process.env.NKSERV_GITHUB_CLIENT_ID,
    clientSecret: process.env.NKSERV_GITHUB_CLIENT_SECRET,
    url: process.env.NKSERV_GITHUB_URL ?? 'https://github.com',
  },
  /** Mises à jour de nkserv : dépôt des versions, et dossier surveillé par le service qui les installe. */
  updates: {
    // Sans réglage, le dépôt officiel : la détection marche dès l'installation.
    url: process.env.NKSERV_UPDATE_URL || packageInfo.repository,
    token: process.env.NKSERV_UPDATE_TOKEN,
    requestDir: process.env.NKSERV_UPDATE_DIR,
    statusFile: process.env.NKSERV_UPDATE_STATUS,
  },
  /** Envoi des alertes par e-mail, par exemple smtps://compte:secret@smtp.exemple.org */
  smtpUrl: process.env.NKSERV_SMTP_URL,
  mailFrom: process.env.NKSERV_MAIL_FROM ?? 'nkserv@localhost',
  /** Dépôts sur réseau privé : réservé aux tests locaux. */
  allowPrivateGit: process.env.NKSERV_ALLOW_PRIVATE_GIT === '1',
}
