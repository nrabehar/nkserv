/** GitHub, GitLab et Gitea tronquent la liste des commits au-delà : impossible alors de conclure. */
const MAX_LISTED = 20

/** Faux seulement quand on est sûr qu'aucun fichier du dossier du service n'a changé. */
export function touchesFolder(body: any, root: string): boolean {
  if (!root || root === '.') return true
  const commits = body?.commits
  if (!Array.isArray(commits) || !commits.length || commits.length >= MAX_LISTED) return true
  const files: string[] = commits.flatMap((commit) => [
    ...(commit?.added ?? []),
    ...(commit?.modified ?? []),
    ...(commit?.removed ?? []),
  ])
  if (!files.length) return true
  const folder = `${root.replace(/^\.\/|\/+$/g, '')}/`
  return files.some((file) => String(file).startsWith(folder))
}
