import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export const ORIGIN = process.env.NKSERV_PUBLIC_URL!
export const BASE_URL = `http://127.0.0.1:${process.env.NKSERV_PORT}`
export const PROXY_PORT = Number(process.env.NKSERV_PROXY_PORT)
export const GIT_PORT = 18077
/** Distingue les exécutions successives dans une même base. */
export const RUN_ID = Date.now().toString(36)

export const ADMIN = 'admin@nkserv.test'
export const DEMO = 'demo@nkserv.test'
export const passwords = Object.fromEntries(
  readFileSync('data/comptes-dev.txt', 'utf8')
    .trim()
    .split('\n')
    .map((line) => line.trim().split(' ') as [string, string]),
)

const { NODE_TEST_CONTEXT: _testContext, ...inherited } = process.env
/** Mesures et facturation accélérées, pour vérifier en secondes ce qui prend des minutes. */
export const serverEnv = {
  ...inherited,
  NKSERV_ALLOW_PRIVATE_GIT: '1',
  NKSERV_WINDOW_SEC: '5',
  NKSERV_BILLING_MS: '2000',
  NKSERV_SAMPLE_MS: '2000',
  NKSERV_VOLUME_MS: '5000',
  NKSERV_ALERT_AFTER_MS: '4000',
}

export const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).trim()
