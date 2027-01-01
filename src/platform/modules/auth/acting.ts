/** Ce qui n'appartient qu'à la personne : son mot de passe, sa double authentification, ses appareils et ses jetons. */
const PERSONAL = ['/api/account', '/api/sessions', '/api/tokens']

/** Un administrateur qui gère un compte règle ses services ; il ne s'ouvre pas un accès durable à sa place. */
export const isPersonal = (path: string) => PERSONAL.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
