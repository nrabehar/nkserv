import assert from 'node:assert/strict'
import { test } from 'node:test'
import { logLevel } from '../../web/src/lib/log-level.ts'

test('le niveau d’une ligne suit son contenu, sans confondre les faux amis', () => {
  const cases = {
    error: ['Error: connexion refusée', 'npm ERR! code 1', '#8 ERROR: process failed', 'Le déploiement a échoué'],
    warn: ['npm warn deprecated inflight@1.0.6', 'level=warning msg="réseau"'],
    success: ['✓ built in 2.1s', 'Server listening on 3000', 'Container api Healthy'],
    info: ['#17 COPY --from=build /app/dist', 'Found 0 errors', 'app.use(errorHandler)'],
  }
  for (const [level, lines] of Object.entries(cases)) for (const line of lines) assert.equal(logLevel(line), level, line)
})
