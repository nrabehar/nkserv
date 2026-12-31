import { dockerApi, dockerRequest, readText, withQuery } from './client.ts'

/** Télécharge une image dont nkserv a besoin pour lui-même, si le serveur ne l'a pas encore. */
export async function ensureImage(image: string, signal?: AbortSignal): Promise<void> {
  const present = () => dockerApi('GET', `/images/${image}/json`)
  try {
    await present()
  } catch {
    console.log(`Téléchargement de ${image}…`)
    const output = await readText(await dockerRequest('POST', withQuery('/images/create', { fromImage: image }), { signal }))
    // Docker répond 200 avant de télécharger : un échec n'apparaît que dans la suite de la réponse.
    await present().catch(() => {
      throw new Error(`Image ${image} non téléchargée : ${/"error":"([^"]*)"/.exec(output)?.[1] ?? 'raison inconnue'}`)
    })
  }
}
