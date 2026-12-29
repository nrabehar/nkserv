// Lit un événement de demande de fusion, quel que soit la forge. Logique pure.
export type PullRequest = { action: 'update' | 'close'; number: number; branch: string; commit: string }

const UPDATES = ['opened', 'reopened', 'synchronize', 'synchronized', 'open', 'reopen', 'update']
const CLOSES = ['closed', 'close', 'merge']

/** `null` pour une demande venant d'un fork : son code recevrait les variables secrètes du service. */
export function readPullRequest(provider: string, body: any): PullRequest | null {
  const gitlab = provider === 'gitlab'
  const request = gitlab ? body?.object_attributes : body?.pull_request
  if (!request) return null
  const sameRepository = gitlab
    ? request.source_project_id !== undefined && request.source_project_id === request.target_project_id
    : !!request.head?.repo?.full_name && request.head.repo.full_name === request.base?.repo?.full_name
  if (!sameRepository) return null
  const action = String((gitlab ? request.action : body.action) ?? '')
  const number = Number(gitlab ? request.iid : request.number)
  const branch = String((gitlab ? request.source_branch : request.head?.ref) ?? '')
  const commit = String((gitlab ? request.last_commit?.id : request.head?.sha) ?? '')
  if (!Number.isInteger(number) || number < 1 || !/^[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}$/.test(branch)) return null
  if (CLOSES.includes(action)) return { action: 'close', number, branch, commit }
  return UPDATES.includes(action) && /^[0-9a-f]{40,64}$/.test(commit) ? { action: 'update', number, branch, commit } : null
}
