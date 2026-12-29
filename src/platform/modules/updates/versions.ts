// Versions publiées : des étiquettes « v1.2.3 » ou « 1.2.3 ». Les préversions sont ignorées.
export const RELEASE_TAG = /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/

function parts(version: string): number[] | undefined {
  return RELEASE_TAG.exec(version)?.slice(1).map(Number)
}

export function isNewer(candidate: string, current: string): boolean {
  const [next, now] = [parts(candidate), parts(current)]
  if (!next || !now) return false
  const index = next.findIndex((value, position) => value !== now[position])
  return index >= 0 && next[index]! > now[index]!
}

/** La plus récente étiquette au-dessus de la version installée, s'il y en a une. */
export const newestRelease = (tags: string[], current: string): string | null =>
  tags.reduce<string | null>((best, tag) => (isNewer(tag, best ?? current) ? tag : best), null)
