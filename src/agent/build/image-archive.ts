import { open } from 'node:fs/promises'

/** Lit les petits fichiers JSON d'une archive d'image, pour contrôler son contenu avant de la charger. */
export async function readTarJson(file: string, wanted: string[]): Promise<Record<string, any>> {
  const handle = await open(file, 'r')
  const out: Record<string, any> = {}
  try {
    const head = Buffer.alloc(512)
    for (let pos = 0; ;) {
      if ((await handle.read(head, 0, 512, pos)).bytesRead < 512 || head[0] === 0) return out
      const cut = (offset: number, size: number) =>
        head
          .subarray(offset, offset + size)
          .toString('latin1')
          .replace(/\0.*$/s, '')
      const name = cut(0, 100).replace(/^\.\//, '')
      const size = parseInt(cut(124, 12).trim() || '0', 8)
      const type = cut(156, 1)
      // Formes inhabituelles (noms longs, tailles binaires) : refusées, elles pourraient cacher un second fichier.
      if (!Number.isFinite(size) || !['', '0', '5'].includes(type)) throw new Error('Archive d’image refusée : format inattendu')
      if (wanted.includes(name)) {
        if (name in out || size > 1 << 20) throw new Error('Archive d’image refusée : contenu suspect')
        const buffer = Buffer.alloc(size)
        await handle.read(buffer, 0, size, pos + 512)
        out[name] = JSON.parse(buffer.toString('utf8'))
      }
      pos += 512 + Math.ceil(size / 512) * 512
    }
  } finally {
    await handle.close()
  }
}

/** Un build malveillant pourrait glisser le nom d'une autre image : seul le nom attendu est accepté. */
export function checkImageArchive(documents: Record<string, any>, tag: string): void {
  const full = tag.includes('.') || tag.startsWith('docker.io/') ? tag : `docker.io/${tag}`
  const ok = (name: unknown) => name === tag || name === full
  const manifest = documents['manifest.json']
  const idx = documents['index.json']
  const tags = Array.isArray(manifest) && manifest.length === 1 ? manifest[0].RepoTags : null
  if (!Array.isArray(tags) || tags.length !== 1 || !ok(tags[0])) throw new Error('Archive d’image refusée : nom inattendu')
  if (idx) {
    if (!Array.isArray(idx.manifests) || idx.manifests.length !== 1) throw new Error('Archive d’image refusée : plusieurs images')
    const annotations = idx.manifests[0].annotations ?? {}
    if (annotations['io.containerd.image.name'] !== undefined && !ok(annotations['io.containerd.image.name']))
      throw new Error('Archive d’image refusée : nom inattendu')
    if (
      annotations['org.opencontainers.image.ref.name'] !== undefined &&
      annotations['org.opencontainers.image.ref.name'] !== tag.split(':').pop() &&
      !ok(annotations['org.opencontainers.image.ref.name'])
    )
      throw new Error('Archive d’image refusée : nom inattendu')
  }
}
