// Calendrier à cinq champs (minute, heure, jour, mois, jour de semaine), en temps universel.
const RANGES = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
] as const

function parseField(text: string, [min, max]: readonly [number, number]): Set<number> {
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part)
    if (!match) throw new Error('Calendrier invalide')
    const [, all, from, to, step] = match
    const start = all === '*' ? min : Number(from)
    const end = all === '*' ? max : Number(to ?? (step ? max : from))
    const by = Number(step ?? 1)
    if (start < min || end > max || start > end || by < 1) throw new Error('Calendrier invalide')
    for (let value = start; value <= end; value += by) values.add(value)
  }
  return values
}

export function parseCron(schedule: string): (date: Date) => boolean {
  const fields = schedule.trim().split(/\s+/)
  if (fields.length !== 5) throw new Error('Calendrier invalide : cinq champs attendus')
  const [minute, hour, day, month, weekday] = fields.map((field, index) => parseField(field, RANGES[index]!))
  // Règle habituelle de cron : jour du mois et jour de semaine tous deux précisés, l'un des deux suffit.
  const either = fields[2] !== '*' && fields[4] !== '*'
  return (date) => {
    const inMonth = day!.has(date.getUTCDate())
    const inWeek = weekday!.has(date.getUTCDay()) || (date.getUTCDay() === 0 && weekday!.has(7))
    return (
      minute!.has(date.getUTCMinutes()) &&
      hour!.has(date.getUTCHours()) &&
      month!.has(date.getUTCMonth() + 1) &&
      (either ? inMonth || inWeek : inMonth && inWeek)
    )
  }
}
