/** Sépare les flux stdout/stderr que Docker multiplexe. */
export function demuxStream(onChunk: (chunk: Buffer, stderr: boolean) => void): (chunk: Buffer) => void {
  let buf: Buffer = Buffer.alloc(0)
  return (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk
    while (buf.length >= 8) {
      const size = buf.readUInt32BE(4)
      if (buf.length < 8 + size) return
      onChunk(buf.subarray(8, 8 + size), buf[0] === 2)
      buf = buf.subarray(8 + size)
    }
  }
}

/** Découpe en lignes, avec une longueur maximale. */
export function splitLines(onLine: (line: string) => void): { push(chunk: Buffer): void; end(): void } {
  let rest = ''
  const dec = new TextDecoder()
  return {
    push(chunk) {
      const parts = (rest + dec.decode(chunk, { stream: true })).split(/\r?\n|\r/)
      rest = parts.pop()!
      if (rest.length > 8192) {
        parts.push(rest)
        rest = ''
      }
      for (const part of parts) if (part) onLine(part.slice(0, 8192))
    },
    end() {
      if (rest) onLine(rest)
      rest = ''
    },
  }
}
