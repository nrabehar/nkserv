import { splitLines } from '../docker/streams.ts'

const PROGRESS = /(objects|deltas|files):\s+\d+% \(/

/** Journal de build limité en taille : au-delà, les lignes sont ignorées. */
export function createBuildLog(maxKb: number, write: (line: string) => void) {
  let size = 0
  let truncated = false
  return splitLines((line) => {
    // Des centaines de pourcentages de git cacheraient le reste : seule la ligne finale de chaque étape reste.
    if (PROGRESS.test(line) && !line.includes('done')) return
    size += line.length
    if (size <= maxKb * 1024) return write(line)
    if (!truncated) write(`[nkserv] Journal coupé à ${maxKb} Ko`)
    truncated = true
  })
}
