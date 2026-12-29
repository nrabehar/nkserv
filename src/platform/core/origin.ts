import type { FastifyRequest } from 'fastify'
import { config } from './config.ts'

/**
 * La requête vient de l'interface elle-même : par l'adresse réglée, ou par celle que le navigateur a demandée
 * (accès par adresse IP avant qu'un domaine soit réglé). Une page d'un autre site n'a ni l'une ni l'autre.
 */
export const sameOrigin = (req: FastifyRequest) =>
  req.headers.origin === config.publicUrl || req.headers.origin === `${req.protocol}://${req.headers.host}`
