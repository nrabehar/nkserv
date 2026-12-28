import { type Row } from '../../core/database.ts'

export const deploymentView = (deployment: Row) => ({
  id: deployment.id,
  status: deployment.status,
  trigger: deployment.trigger,
  ref: deployment.git_ref,
  image: deployment.snapshot.image,
  error: deployment.error,
  imageMb: deployment.image_mb,
  kept: deployment.image_kept,
  createdAt: deployment.created_at,
  startedAt: deployment.started_at,
  finishedAt: deployment.finished_at,
})
