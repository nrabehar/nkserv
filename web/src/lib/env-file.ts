/** Conversion entre l'objet de variables et le texte « NOM=valeur » modifié par l'utilisateur. */
export const stringifyEnv = (env: Record<string, string>) =>
  Object.entries(env)
    .map(([name, value]) => `${name}=${/[\n"]|^\s|\s$/.test(value) ? JSON.stringify(value) : value}`)
    .join('\n')

export function parseEnv(text: string): Record<string, string> {
  const lines = text
    .split('\n')
    .map((line) => line.trim().replace(/^export\s+/, ''))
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

/** Le message à montrer tant que le texte ne peut pas être enregistré. */
export function envError(text: string): string | undefined {
  try {
    parseEnv(text)
  } catch (error) {
    return (error as Error).message
  }
}

export const countEnv = (text: string) => text.split('\n').filter((line) => /^\s*[^#\s=][^=]*=/.test(line)).length

/** Cache les valeurs et garde les noms lisibles. */
export const maskEnv = (text: string) => text.replace(/^([^=\n#]+=).+$/gm, '$1••••••••')

/** Remplace la ligne qui porte ce nom, ou l'ajoute à la fin. */
export function upsertEnv(text: string, name: string, value: string) {
  const line = stringifyEnv({ [name]: value })
  const lines = text.split('\n')
  const index = lines.findIndex((entry) => entry.trim().startsWith(`${name}=`))
  if (index >= 0) lines[index] = line
  else {
    while (lines.length && !lines.at(-1)!.trim()) lines.pop()
    lines.push(line)
  }
  return lines.join('\n')
}
