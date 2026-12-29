import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned, UUID } from '../../core/ownership.ts'
import { badRequest, parseChoice, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { notify } from '../notifications/notifications.service.ts'

export async function membersRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.method !== 'GET' && req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
  })

  app.get<ApiRequest>('/api/projects/:id/members', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    return queryMany(
      'SELECT u.id, u.email, m.role FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = $1 ORDER BY u.email',
      [project.id],
    )
  })

  app.post<ApiRequest>('/api/projects/:id/members', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const email = parseString(req.body?.email, 'Adresse').toLowerCase()
    const role = parseChoice(req.body?.role, 'Rôle', ['viewer', 'developer'])
    const user = await queryOne('SELECT id FROM users WHERE email = $1', [email])
    if (!user) badRequest('Aucun compte avec cette adresse : l’administrateur doit d’abord le créer')
    if (user!.id === req.user.id) badRequest('Vous êtes déjà propriétaire')
    await queryMany(
      `INSERT INTO project_members(project_id, user_id, role) VALUES ($1,$2,$3)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [project.id, user!.id, role],
    )
    await notify(user!.id, `projet:${project.id}:${role}`, `${req.user.email} vous a ajouté au projet « ${project.name} ».`)
    await audit(req, 'projet.membre.ajouter', project.id, { membre: email, role })
    return { ok: true }
  })

  // Le propriétaire retire un membre ; un membre peut se retirer lui-même.
  app.delete<{ Params: { id: string; userId: string } }>('/api/projects/:id/members/:userId', async (req) => {
    const { id, userId } = req.params
    if (!UUID.test(id) || !UUID.test(userId)) throw new HttpError(404, 'Membre introuvable')
    if (userId !== req.user.id) await findOwned('projects', id, req.user.id)
    const removed = await queryOne('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 RETURNING 1', [id, userId])
    if (!removed) throw new HttpError(404, 'Membre introuvable')
    await audit(req, 'projet.membre.retirer', id, { membre: userId })
    return { ok: true }
  })
}
