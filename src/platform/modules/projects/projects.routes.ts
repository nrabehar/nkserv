import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseSlug } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { assertAccountActive, lockUser } from '../quotas/quotas.service.ts'
import { askAgent, isServerOnline } from '../servers/agent-hub.ts'
import { appUrl } from '../domains/app-url.ts'
import { serviceView } from '../services/service.view.ts'

export async function projectsRoutes(app: FastifyInstance) {
  // --- Projets et services
  app.get('/api/projects', async (req) => {
    const projects = await queryMany(
      'SELECT p.*, s.name AS server FROM projects p JOIN servers s ON s.id = p.server_id WHERE user_id = $1 ORDER BY p.created_at',
      [req.user.id],
    )
    const services = await queryMany(
      "SELECT s.*, EXISTS(SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying')) AS busy FROM services s WHERE user_id = $1 ORDER BY created_at",
      [req.user.id],
    )
    // Ce que la carte d'un service affiche : son adresse et son dernier déploiement.
    const domains = await queryMany(
      'SELECT d.service_id, d.hostname FROM domains d JOIN services s ON s.id = d.service_id WHERE s.user_id = $1 AND d.verified ORDER BY d.platform, d.created_at DESC',
      [req.user.id],
    )
    const latest = await queryMany(
      'SELECT DISTINCT ON (service_id) service_id, status, trigger, error, created_at AS "createdAt" FROM deployments WHERE user_id = $1 ORDER BY service_id, created_at DESC',
      [req.user.id],
    )
    const card = (service: Row) => {
      const domain = domains.find((d) => d.service_id === service.id)
      const { service_id: _serviceId, ...lastDeployment } = latest.find((d) => d.service_id === service.id) ?? {}
      return {
        url: domain ? appUrl(domain.hostname) : null,
        lastDeployment: _serviceId ? lastDeployment : null,
      }
    }
    return projects.map((project) => ({
      id: project.id,
      name: project.name,
      server: project.server,
      online: isServerOnline(project.server_id),
      services: services
        .filter((s) => s.project_id === project.id)
        .map((s) => ({ ...serviceView(s, project.server_id), ...card(s) })),
    }))
  })

  app.post<ApiRequest>('/api/projects', async (req) => {
    const name = parseSlug(req.body?.name, 'Nom du projet')
    const created = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      assertAccountActive(user)
      if ((await queryOne('SELECT count(*)::int AS n FROM projects WHERE user_id = $1', [user.id], db))!.n >= limits.services)
        throw new HttpError(409, 'Quota dépassé (projets)')
      // Le nouveau projet va sur le serveur qui a le moins de mémoire réservée.
      const server = await queryOne(
        `SELECT s.id FROM servers s LEFT JOIN projects p ON p.server_id = s.id LEFT JOIN services x ON x.project_id = p.id WHERE s.enabled AND s.last_seen IS NOT NULL GROUP BY s.id ORDER BY coalesce(sum(x.memory_mb),0) LIMIT 1`,
        [],
        db,
      )
      if (!server) throw new HttpError(503, 'Aucun serveur disponible')
      return (
        (await queryOne(
          'INSERT INTO projects(user_id, server_id, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id, name',
          [user.id, server.id, name],
          db,
        )) ?? badRequest('Un projet porte déjà ce nom')
      )
    })
    await audit(req, 'projet.creer', created.id)
    return created
  })

  app.delete<ApiRequest>('/api/projects/:id', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    if (await queryOne('SELECT 1 FROM services WHERE project_id = $1', [project.id]))
      throw new HttpError(409, 'Supprimer d’abord les services du projet')
    await askAgent(project.server_id, 'removeProject', { projectId: project.id })
    await queryMany('DELETE FROM projects WHERE id = $1', [project.id])
    await audit(req, 'projet.supprimer', project.id)
    return { ok: true }
  })
}
