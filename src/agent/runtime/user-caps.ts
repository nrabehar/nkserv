// Plafond commun aux applications d'un utilisateur. Le noyau l'oublie au redémarrage du serveur,
// et systemd peut le retirer quand plus aucun conteneur ne tourne : il est donc retenu ici et reposé.
import type { Limits } from '../../shared/types.ts'
import { appCapFor, setUserCap } from './cgroups.ts'

export class AppCaps {
  readonly #known = new Map<string, { limits: Limits; extraMb: number }>()
  readonly #write: typeof setUserCap

  constructor(write: typeof setUserCap) {
    this.#write = write
  }

  /** `extraMb` : marge d'une bascule en cours, gardée tant qu'elle n'est pas remise à zéro. */
  apply(userId: string, limits: Limits, extraMb = this.#known.get(userId)?.extraMb ?? 0): Promise<string> {
    this.#known.set(userId, { limits, extraMb })
    return this.#write('apps', userId, appCapFor(limits, extraMb))
  }

  async reapply(userId: string): Promise<void> {
    const cap = this.#known.get(userId)
    if (cap) await this.apply(userId, cap.limits)
  }
}

export const appCaps = new AppCaps(setUserCap)
