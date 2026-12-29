// Les variables du service, telles que le build les reçoit.

/** Fichier monté comme secret : lu par un RUN, il ne reste pas dans l'image. Les noms sont validés par la plateforme. */
export const envFile = (env: Record<string, string>) =>
  Object.entries(env)
    .map(([name, value]) => `export ${name}='${value.replaceAll("'", `'\\''`)}'\n`)
    .join('')

/**
 * Pour les Dockerfile du dépôt : chaque variable est offerte en argument, retenu seulement par un ARG.
 * BUILDKIT_* réglerait le constructeur lui-même.
 */
export const buildArgs = (env: Record<string, string>) =>
  Object.entries(env)
    .filter(([name]) => !name.startsWith('BUILDKIT_'))
    .map(([name, value]) => `--opt=build-arg:${name}=${value}`)
