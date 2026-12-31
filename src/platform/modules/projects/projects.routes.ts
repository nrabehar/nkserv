import type { FastifyInstance } from 'fastify'
import { decrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseSlug } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { environmentsOf, insertProject } from '../environments/environments.service.ts'
import { assertAccountActive, lockUser } from '../quotas/quotas.service.ts'
import { askAgent, isServerOnline } from '../servers/agent-hub.ts'
import { appUrl } from '../domains/app-url.ts'
import { linksBetween } from '../services/service-links.ts'
import { serviceView } from '../services/service.view.ts'

export async function projectsRoutes(app: FastifyInstance) {
  // --- Projets et services
  app.get('/api/projects', async (req) => {
    // Ses propres projets, puis ceux où il est membre.
    const projects = await queryMany(
      `SELECT p.*, s.name AS server, CASE WHEN p.user_id = $1 THEN 'owner' ELSE m.role END AS role, u.email AS owner
       FROM projects p JOIN servers s ON s.id = p.server_id JOIN users u ON u.id = p.user_id
       LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
       WHERE p.user_id = $1 OR m.user_id IS NOT NULL ORDER BY p.user_id <> $1, p.created_at`,
      [req.user.id],
    )
    const ids = projects.map((p) => p.id)
    const environments = await environmentsOf(ids)
    const services = await queryMany(
      "SELECT s.*, EXISTS(SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying')) AS busy FROM services s WHERE s.project_id = ANY($1) ORDER BY created_at",
      [ids],
    )
    // Ce que la carte d'un service affiche : son adresse et son dernier déploiement.
    const domains = await queryMany(
      'SELECT d.service_id, d.hostname FROM domains d JOIN services s ON s.id = d.service_id WHERE s.project_id = ANY($1) AND d.verified ORDER BY d.platform, d.created_at DESC',
      [ids],
    )
    const latest = await queryMany(
      'SELECT DISTINCT ON (d.service_id) d.service_id, d.status, d.trigger, d.error, d.created_at AS "createdAt" FROM deployments d JOIN services s ON s.id = d.service_id WHERE s.project_id = ANY($1) ORDER BY d.service_id, d.created_at DESC',
      [ids],
    )
    const volumes = await queryMany(
      'SELECT v.service_id, v.mount_path FROM volumes v JOIN services s ON s.id = v.service_id WHERE s.project_id = ANY($1) ORDER BY v.name',
      [ids],
    )
    const links = linksBetween(
      services.map((s) => ({
        id: s.id,
        name: s.name,
        environmentId: s.environment_id,
        env: s.env_enc ? JSON.parse(decrypt(s.env_enc)) : {},
        compose: s.config.composeEnc ? decrypt(s.config.composeEnc) : undefined,
      })),
    )
    const card = (service: Row) => {
      const domain = domains.find((d) => d.service_id === service.id)
      const { service_id: _serviceId, ...lastDeployment } = latest.find((d) => d.service_id === service.id) ?? {}
      return {
        url: domain ? appUrl(domain.hostname) : null,
        lastDeployment: _serviceId ? lastDeployment : null,
        volumes: volumes.filter((v) => v.service_id === service.id).map((v) => v.mount_path),
        uses: links.get(service.id) ?? [],
      }
    }
    return projects.map((project) => ({
      id: project.id,
      name: project.name,
      tags: project.tags,
      role: project.role,
      owner: project.role === 'owner' ? undefined : project.owner,
      server: project.server,
      online: isServerOnline(project.server_id),
      createdAt: project.created_at,
      environments: environments
        .filter((e) => e.project_id === project.id)
        .map((e) => ({ id: e.id, name: e.name, isDefault: e.isDefault })),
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
        `SELECT s.id FROM servers s LEFT JOIN projects p ON p.server_id = s.id LEFT JOIN services x ON x.project_id = p.id WHERE s.enabled AND s.last_seen IS NOT NULL GROUP BY s.id ORDER BY coalesce(sum(x.memory_mb * x.replicas),0) LIMIT 1`,
        [],
        db,
      )
      if (!server) throw new HttpError(503, 'Aucun serveur disponible')
      const project = await insertProject(db, user.id, server.id, name)
      if (!project) badRequest('Un projet porte déjà ce nom')
      return project!
    })
    await audit(req, 'projet.creer', created.id)
    return created
  })

  app.patch<ApiRequest>('/api/projects/:id', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const name = parseSlug(req.body?.name, 'Nom du projet')
    const taken = 'SELECT 1 FROM projects WHERE user_id = $1 AND name = $2 AND id <> $3'
    if (await queryOne(taken, [req.user.id, name, project.id])) badRequest('Un projet porte déjà ce nom')
    await queryMany('UPDATE projects SET name = $2 WHERE id = $1', [project.id, name])
    await audit(req, 'projet.renommer', project.id)
    return { ok: true }
  })

  app.put<ApiRequest>('/api/projects/:id/tags', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const list = Array.isArray(req.body?.tags) ? req.body.tags : badRequest('Étiquettes invalides')
    if (list.length > 8) badRequest('8 étiquettes au plus')
    const tags = [...new Set(list.map((tag: unknown) => parseSlug(tag, 'Étiquette')))]
    await queryMany('UPDATE projects SET tags = $2 WHERE id = $1', [project.id, tags])
    await audit(req, 'projet.modifier', project.id)
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/projects/:id', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    if (await queryOne('SELECT 1 FROM services WHERE project_id = $1', [project.id]))
      throw new HttpError(409, 'Supprimer d’abord les services du projet')
    for (const environment of await environmentsOf([project.id]))
      await askAgent(project.server_id, 'removeNetwork', { networkId: environment.id })
    await queryMany('DELETE FROM projects WHERE id = $1', [project.id])
    await audit(req, 'projet.supprimer', project.id)
    return { ok: true }
  })
}
