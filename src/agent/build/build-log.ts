import { splitLines } from '../docker/streams.ts'

/** Journal de build limité en taille : au-delà, les lignes sont ignorées. */
export function createBuildLog(maxKb: number, write: (line: string) => void) {
  let size = 0
  let truncated = false
  return splitLines((line) => {
    size += line.length
    if (size <= maxKb * 1024) return write(line)
    if (!truncated) write(`[nkserv] Journal coupé à ${maxKb} Ko`)
    truncated = true
  })
}
