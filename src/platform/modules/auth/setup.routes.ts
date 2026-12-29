// Le premier compte se crée dans le navigateur, avec le code que l'installation a affiché.
import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { safeEqual } from '../../core/crypto.ts'
import { queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { sameOrigin } from '../../core/origin.ts'
import { badRequest, parseString } from '../../core/validation.ts'
import { createSession, setSessionCookie, throttle } from './login.service.ts'
import { hashPassword } from './password.ts'

const hasAdmin = async (db?: Parameters<typeof queryOne>[2]) =>
  !!(await queryOne("SELECT 1 FROM users WHERE role = 'admin'", [], db))

export async function setupRoutes(app: FastifyInstance) {
  app.get('/api/setup', async () => ({ needed: !(await hasAdmin()) }))

  app.post<ApiRequest>('/api/setup', async (req, reply) => {
    if (!sameOrigin(req)) throw new HttpError(403, 'Origine refusée')
    throttle(`installation:${req.ip}`, 10)
    if (!config.setupCode || !safeEqual(String(req.body?.code ?? ''), config.setupCode))
      throw new HttpError(403, "Code d'installation incorrect")
    const email = parseString(req.body?.email, 'Adresse', 200).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) badRequest('Adresse e-mail invalide')
    const password = String(req.body?.password ?? '')
    if (password.length < 12 || password.length > 200) badRequest('Mot de passe : 12 caractères au moins')
    const hash = await hashPassword(password)
    const id = await transaction(async (db) => {
      // Deux envois simultanés ne créent pas deux comptes.
      await db.query('LOCK TABLE users IN EXCLUSIVE MODE')
      if (await hasAdmin(db)) throw new HttpError(409, 'Le compte administrateur existe déjà')
      const user = await queryOne(
        "INSERT INTO users(email, password_hash, role, plan_id) SELECT $1, $2, 'admin', id FROM plans ORDER BY price DESC LIMIT 1 RETURNING id",
        [email, hash],
        db,
      )
      return user!.id as string
    })
    setSessionCookie(reply, await createSession(id, { ip: req.ip, userAgent: req.headers['user-agent'] }))
    return { ok: true }
  })
}
