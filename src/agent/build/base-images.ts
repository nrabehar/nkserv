/** Images nommées par les « FROM » d'un Dockerfile, sans les étapes internes ni les noms variables. */
export function baseImages(dockerfile: string): string[] {
  const stages = new Set<string>()
  const images = new Set<string>()
  for (const [, image, stage] of dockerfile.matchAll(/^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/gim)) {
    if (!stages.has(image!.toLowerCase()) && image !== 'scratch' && /^[\w./:@-]+$/.test(image!)) images.add(image!)
    if (stage) stages.add(stage.toLowerCase())
  }
  return [...images].slice(0, 8)
}
