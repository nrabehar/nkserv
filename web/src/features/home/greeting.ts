const GREETINGS = {
  morning: ['Bonjour, bon début de journée !', 'Bonjour, on déploie quoi ?', 'Bonjour et bon retour !'],
  afternoon: ['Bonjour, bon après-midi !', 'Bonjour, comment ça avance ?', 'Bonjour, qu’est-ce qui mijote ?'],
  evening: ['Bonsoir, bonne soirée !', 'Bonsoir, comment ça avance ?', 'Bonsoir, encore un déploiement ?'],
  night: ['Bonsoir, on travaille tard ?', 'Bonsoir, encore un déploiement ?'],
}
// Tirée une fois par chargement : la phrase ne change pas à chaque rafraîchissement.
const seed = Math.random()

export function greeting(hour = new Date().getHours()) {
  const period =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night'
  const options = GREETINGS[period]
  return options[Math.floor(seed * options.length)]!
}
