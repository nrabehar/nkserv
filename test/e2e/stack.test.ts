// Test de bout en bout : vraie base de développement, vrais conteneurs, vrais builds.
import { after, before, describe } from 'node:test'
import { billingScenario } from './scenarios/billing.ts'
import { buildScenario } from './scenarios/builds.ts'
import { composeScenario } from './scenarios/compose.ts'
import { databaseScenario } from './scenarios/database.ts'
import { publicationScenario } from './scenarios/publication.ts'
import { securityScenario } from './scenarios/security.ts'
import { terminalScenario } from './scenarios/terminal.ts'
import { Stack } from './support/stack.ts'

const stack = new Stack()
const app = { id: '', host: '' }

before(() => stack.start(), { timeout: 150_000 })
after(() => stack.stop())

describe('publication', () => publicationScenario(stack, app))

describe('sécurité', { concurrency: 1 }, () => securityScenario(stack))

describe('scénarios indépendants', { concurrency: 3 }, () => {
  // Le quota de démonstration ne suffit pas à trois scénarios en même temps.
  before(() => stack.setBaseOverrides({ cpu: 3, memoryMb: 1024 }))
  // Dans un scénario, chaque test dépend du précédent.
  describe('builds', { concurrency: 1 }, () => buildScenario(stack))
  describe('Compose et terminal', { concurrency: 1 }, () => {
    composeScenario(stack)
    terminalScenario(stack)
  })
  describe('base de données', { concurrency: 1 }, () => databaseScenario(stack))
})

describe('abonnement et nettoyage', () => billingScenario(stack, app))
