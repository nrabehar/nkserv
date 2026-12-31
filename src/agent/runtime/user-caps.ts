// Plafond commun aux applications d'un utilisateur. Le noyau l'oublie au redémarrage du serveur,
// et systemd peut le retirer quand plus aucun conteneur ne tourne : il est donc retenu ici et reposé.
import { readFile, rename, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Limits } from '../../shared/types.ts'
import { agentConfig } from '../config.ts'
import { appCapFor, setUserCap } from './cgroups.ts'

export class AppCaps {
  readonly #known = new Map<string, { limits: Limits; extraMb: number }>()
  readonly #write: typeof setUserCap
  readonly #file: string
  #saving: Promise<void> = Promise.resolve()

  constructor(write: typeof setUserCap, file: string) {
    this.#write = write
    this.#file = file
  }

  /** `extraMb` : marge d'une bascule en cours, gardée tant qu'elle n'est pas remise à zéro. */
  apply(userId: string, limits: Limits, extraMb = this.#known.get(userId)?.extraMb ?? 0): Promise<string> {
    const changed = JSON.stringify(this.#known.get(userId)?.limits) !== JSON.stringify(limits)
    this.#known.set(userId, { limits, extraMb })
    if (changed) this.#save()
    return this.#write('apps', userId, appCapFor(limits, extraMb))
  }

  async reapply(userId: string): Promise<void> {
    const cap = this.#known.get(userId)
    if (cap) await this.apply(userId, cap.limits)
  }

  /** Au démarrage : les applications déjà relancées par Docker sont plafonnées sans attendre la plateforme. */
  async restore(): Promise<void> {
    const saved: [string, Limits][] = await readFile(this.#file, 'utf8').then(JSON.parse, () => [])
    for (const [userId, limits] of saved)
      await this.apply(userId, limits, 0).catch((error) => console.error('plafond', userId, error.message))
    await this.#saving
  }

  /** Une écriture à la fois ; un échec n'empêche pas d'appliquer le plafond. */
  #save() {
    this.#saving = this.#saving
      .then(async () => {
        const content = JSON.stringify([...this.#known].map(([userId, { limits }]) => [userId, limits]))
        await mkdir(dirname(this.#file), { recursive: true })
        await writeFile(`${this.#file}.tmp`, content, { mode: 0o600 })
        await rename(`${this.#file}.tmp`, this.#file)
      })
      .catch((error) => console.error('plafonds non enregistrés :', error.message))
  }

  saved = () => this.#saving
}

export const appCaps = new AppCaps(setUserCap, join(agentConfig.stateDir, 'plafonds.json'))
