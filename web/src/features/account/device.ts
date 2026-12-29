const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
]

/** Un nom lisible à partir de l'en-tête du navigateur. L'ordre des listes compte. */
export function describeDevice(userAgent: string | null) {
  const find = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1]
  const system = find(SYSTEMS)
  const browser = find(BROWSERS)
  return {
    name: browser && system ? `${browser} sur ${system}` : (browser ?? system ?? 'Script ou appareil inconnu'),
    mobile: system === 'iOS' || system === 'Android',
  }
}
