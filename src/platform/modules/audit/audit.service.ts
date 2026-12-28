import type { FastifyRequest } from 'fastify'
import { queryMany } from '../../core/database.ts'

export const audit = (req: FastifyRequest, action: string, target?: string, detail: object = {}) =>
  queryMany('INSERT INTO audit_log(user_id, action, target, ip, detail) VALUES ($1,$2,$3,$4,$5)', [
    req.user?.id ?? null,
    action,
    target ?? null,
    req.ip,
    JSON.stringify(detail),
  ])
