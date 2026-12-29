import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readPullRequest } from '../../src/platform/modules/git/pull-request.ts'

const sha = 'a'.repeat(40)
const github = (action: string, head = 'equipe/projet') => ({
  action,
  pull_request: {
    number: 7,
    head: { ref: 'essai', sha, repo: { full_name: head } },
    base: { repo: { full_name: 'equipe/projet' } },
  },
})

test('GitHub et GitLab donnent le même résultat', () => {
  const expected = { action: 'update', number: 7, branch: 'essai', commit: sha }
  assert.deepEqual(readPullRequest('github', github('opened')), expected)
  const merge = {
    action: 'open',
    iid: 7,
    source_branch: 'essai',
    last_commit: { id: sha },
    source_project_id: 1,
    target_project_id: 1,
  }
  assert.deepEqual(readPullRequest('gitlab', { object_attributes: merge }), expected)
  assert.equal(readPullRequest('github', github('closed'))?.action, 'close')
})

test('une demande venant d’un fork est ignorée', () => {
  assert.equal(readPullRequest('github', github('opened', 'intrus/projet')), null)
  assert.equal(
    readPullRequest('gitlab', { object_attributes: { action: 'open', source_project_id: 2, target_project_id: 1 } }),
    null,
  )
})
