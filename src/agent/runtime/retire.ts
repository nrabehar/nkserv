type Listed = { Id: string; Created: number; Labels: Record<string, string> }

/**
 * Ce qu'une mise en ligne peut retirer : les versions antérieures à celle qu'on garde. Le retrait a lieu
 * quelques secondes après : un déploiement lancé entre-temps a des conteneurs plus récents, à laisser.
 */
export function retirable<T extends Listed>(containers: T[], keep: string): T[] {
  const kept = containers.filter((container) => container.Labels['nkserv.deployment'] === keep)
  const newest = Math.max(...kept.map((container) => container.Created))
  return containers.filter((container) => !kept.includes(container) && container.Created <= newest)
}
