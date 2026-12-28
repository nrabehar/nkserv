/** Conversion entre l'objet de variables et le texte « NOM=valeur » modifié par l'utilisateur. */
export const stringifyEnv = (env: Record<string, string>) =>
  Object.entries(env)
    .map(([name, value]) => `${name}=${/[\n"]/.test(value) ? JSON.stringify(value) : value}`)
    .join('\n')

export function parseEnv(text: string): Record<string, string> {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
  return Object.fromEntries(
    lines.map((line) => {
      const separator = line.indexOf('=')
      if (separator < 1) throw new Error(`Ligne sans « = » : ${line.slice(0, 40)}`)
      const value = line.slice(separator + 1).trim()
      return [line.slice(0, separator).trim(), /^".*"$/.test(value) ? JSON.parse(value) : value]
    }),
  )
}
