export type RemoteBranches = { branches: string[]; defaultBranch: string | null }

/** Découpe la réponse d'un serveur Git en lignes (format « pkt-line »). */
function* packetLines(body: Buffer): Generator<string> {
  for (let offset = 0; offset + 4 <= body.length;) {
    const length = Number.parseInt(body.toString('latin1', offset, offset + 4), 16)
    if (Number.isNaN(length)) return
    // 0000, 0001 et 0002 sont des séparateurs sans contenu.
    if (length < 4) {
      offset += 4
      continue
    }
    yield body.toString('utf8', offset + 4, offset + length)
    offset += length
  }
}

/** Lit la liste des branches qu'un serveur Git annonce en HTTP. */
export function parseRefAdvertisement(body: Buffer): RemoteBranches {
  const branches: string[] = []
  let defaultBranch: string | null = null
  for (const line of packetLines(body)) {
    defaultBranch ??= line.match(/symref=HEAD:refs\/heads\/([^\s\0]+)/)?.[1] ?? null
    const branch = line.match(/^[0-9a-f]{40,64} refs\/heads\/([^\s\0]+)/)?.[1]
    if (branch) branches.push(branch)
  }
  return { branches: branches.sort(), defaultBranch }
}

export function parseTags(body: Buffer): string[] {
  const tags = new Set<string>()
  for (const line of packetLines(body)) {
    const tag = line.match(/^[0-9a-f]{40,64} refs\/tags\/([^\s\0^]+)/)?.[1]
    if (tag) tags.add(tag)
  }
  return [...tags]
}
