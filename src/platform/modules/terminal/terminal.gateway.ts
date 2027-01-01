import type { FastifyRequest } from 'fastify'
import { safeEqual } from '../../core/crypto.ts'
import { queryMany } from '../../core/database.ts'
import { findShared } from '../../core/ownership.ts'
import { sameOrigin } from '../../core/origin.ts'
import { findSessionUser, readSession } from '../auth/session.ts'
import { askAgent, callAgent } from '../servers/agent-hub.ts'
import { getServerId } from '../services/service.helpers.ts'

export const terminalTickets = new Map<
  string,
  { user: string; actor?: string; service: string; unit?: string; session: string; until: number }
>()

export const openTerminals = new Map<string, number>()

export async function handleTerminal(ws: any, req: FastifyRequest) {
  if (!sameOrigin(req)) return ws.close(4003, 'origine refusée')
  let call: ReturnType<typeof callAgent> | undefined
  let idleTimer: NodeJS.Timeout | undefined
  let user = ''
  let check: NodeJS.Timeout | undefined
  const hard = setTimeout(() => ws.close(4000, 'durée maximale'), 4 * 3600_000)
  const first = setTimeout(() => ws.close(4001, 'ticket attendu'), 5000)
  const touch = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => ws.close(4000, 'inactivité'), 15 * 60_000)
  }
  ws.on('error', () => {})
  ws.on('close', () => {
    for (const timer of [hard, first, idleTimer]) clearTimeout(timer)
    clearInterval(check)
    if (user) openTerminals.set(user, openTerminals.get(user)! - 1)
  })
  let server = ''
  ws.on('message', async (raw: Buffer) => {
    try {
      const message = JSON.parse(raw.toString())
      const size = (value: unknown, fallback: number) =>
        Number.isInteger(value) && (value as number) > 0 && (value as number) < 1000 ? (value as number) : fallback
      if (call) {
        touch()
        return call.input(
          typeof message.data === 'string'
            ? { data: message.data }
            : { cols: size(message.cols, 80), rows: size(message.rows, 24) },
        )
      }
      if (user) return
      const ticket = terminalTickets.get(message.ticket)
      terminalTickets.delete(message.ticket)
      if (!ticket || ticket.until < Date.now() || !safeEqual(ticket.session, readSession(req) ?? ''))
        return ws.close(4001, 'ticket refusé')
      if ((openTerminals.get(ticket.user) ?? 0) >= 3) return ws.close(4008, '3 terminaux au maximum')
      user = ticket.user
      openTerminals.set(user, (openTerminals.get(user) ?? 0) + 1)
      clearTimeout(first)
      const service = await findShared('services', ticket.service, user, 'developer')
      server = await getServerId(service)
      await queryMany('INSERT INTO audit_log(user_id, account_id, action, target, ip) VALUES ($1,$2,$3,$4,$5)', [
        ticket.actor ?? user,
        ticket.actor ? user : null,
        'terminal.ouvrir',
        service.id,
        req.ip,
      ])
      call = callAgent(
        server,
        'terminal',
        { serviceId: service.id, unit: ticket.unit, cols: size(message.cols, 80), rows: size(message.rows, 24) },
        (event) => {
          if (event.data && ws.readyState === 1) ws.send(event.data)
        },
      )
      const id = call.id
      ws.on('close', () => {
        void askAgent(server, 'stopStream', { id }).catch(() => {})
        void queryMany('INSERT INTO audit_log(user_id, account_id, action, target, ip) VALUES ($1,$2,$3,$4,$5)', [
          ticket.actor ?? user,
          ticket.actor ? user : null,
          'terminal.fermer',
          service.id,
          req.ip,
        ])
      })
      // La déconnexion, le retour d'un administrateur sur son compte, la suspension ou le retrait du projet ferme aussi le terminal.
      check = setInterval(async () => {
        const account = await findSessionUser(ticket.session).catch(() => undefined)
        if (!account || account.id !== user || account.status !== 'active') return ws.close(4001, 'session terminée')
        await findShared('services', ticket.service, user, 'developer').catch(() => ws.close(4001, 'accès retiré'))
      }, 30_000)
      touch()
      call.done.then(
        () => ws.close(1000, 'terminé'),
        (e) => ws.close(4000, String(e.message).slice(0, 100)),
      )
      if (ws.readyState !== 1) void askAgent(server, 'stopStream', { id }).catch(() => {})
    } catch {
      ws.close(4002, 'message invalide')
    }
  })
}
