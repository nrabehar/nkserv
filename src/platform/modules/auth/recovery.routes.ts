import type { FastifyInstance, FastifyRequest } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { sameOrigin } from '../../core/origin.ts'
import { parseString } from '../../core/validation.ts'
import { emailAvailable, sendMail } from '../notifications/delivery.ts'
import { throttle } from './login.service.ts'
import { createPasswordLink, redeemPasswordLink } from './recovery.service.ts'

/** Routes publiques : la personne n'a pas de session. */
export async function recoveryRoutes(app: FastifyInstance) {
  const fromInterface = (req: FastifyRequest) => {
    if (!sameOrigin(req)) throw new HttpError(403, 'Origine refusée')
  }

  app.post<ApiRequest>('/api/auth/forgot', async (req) => {
    fromInterface(req)
    const email = parseString(req.body?.email, 'Adresse').toLowerCase()
    throttle(`oubli-ip:${req.ip}`, 10)
    throttle(`oubli:${email}`, 3)
    const user = emailAvailable ? await queryOne('SELECT id FROM users WHERE email = $1', [email]) : null
    // Même réponse et même durée que le compte existe ou non : l'envoi se fait sans être attendu.
    if (user)
      void createPasswordLink(user.id, 1)
        .then((link) =>
          sendMail(
            email,
            'nkserv : nouveau mot de passe',
            `Choisissez un nouveau mot de passe (lien valable 1 heure) :\n${link}`,
          ),
        )
        .catch((error) => console.error('oubli :', error.message))
    return { ok: true }
  })

  app.post<ApiRequest>('/api/auth/reset', async (req) => {
    fromInterface(req)
    throttle(`lien:${req.ip}`, 20)
    const userId = await redeemPasswordLink(String(req.body?.token ?? ''), String(req.body?.password ?? ''))
    await queryMany('INSERT INTO audit_log(user_id, action, ip) VALUES ($1,$2,$3)', [userId, 'compte.motdepasse', req.ip])
    return { ok: true }
  })
}
