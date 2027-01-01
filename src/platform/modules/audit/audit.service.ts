import type { FastifyRequest } from 'fastify'
import { queryMany } from '../../core/database.ts'

/** L'auteur est la personne connectée. Un administrateur qui gère un compte y laisse son propre nom. */
export const audit = (req: FastifyRequest, action: string, target?: string, detail: object = {}) =>
  queryMany('INSERT INTO audit_log(user_id, account_id, action, target, ip, detail) VALUES ($1,$2,$3,$4,$5,$6)', [
    req.user?.actor_id ?? req.user?.id ?? null,
    req.user?.actor_id ? req.user.id : null,
    action,
    target ?? null,
    req.ip,
    JSON.stringify(detail),
  ])
