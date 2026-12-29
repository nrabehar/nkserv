import type { FastifyInstance } from 'fastify'
import { decrypt } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { badRequest } from '../../core/validation.ts'
import { handleAppEvent, handleGitEvent, isPullRequest } from './git-events.service.ts'
import { githubApp } from './github-app.service.ts'
import { verifyHook } from './webhook-signature.ts'

export async function webhookRoutes(app: FastifyInstance) {
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 5 << 20 }, (_r, b, done) => done(null, b))
  app.post<{ Params: { id: string }; Body: Buffer }>('/hooks/:id', async (req, reply) => {
    const service = /^[0-9a-f-]{36}$/.test(req.params.id)
      ? await queryOne("SELECT * FROM services WHERE id = $1 AND kind IN ('git','compose') AND config->>'url' IS NOT NULL", [
          req.params.id,
        ])
      : undefined
    const hook = service && Buffer.isBuffer(req.body) ? verifyHook(req.headers, req.body, decrypt(service.hook_secret_enc)) : null
    if (!service || !hook) throw new HttpError(401, 'Signature invalide')
    if (hook.event !== 'push' && !isPullRequest(hook)) return { ignored: 'événement' }
    return reply.code(202).send(await handleGitEvent(service, hook, readJson(req.body)))
  })

  app.post<{ Body: Buffer }>('/hooks/github', async (req, reply) => {
    const secret = (await githubApp())?.webhookSecret
    const hook = secret && Buffer.isBuffer(req.body) ? verifyHook(req.headers, req.body, secret) : null
    if (!hook) throw new HttpError(401, 'Signature invalide')
    return reply.code(202).send(await handleAppEvent(hook, readJson(req.body)))
  })
}

function readJson(raw: Buffer): any {
  try {
    return JSON.parse(raw.toString('utf8'))
  } catch {
    return badRequest('JSON attendu')
  }
}
