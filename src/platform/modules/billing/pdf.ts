// PDF minimal d'une ou plusieurs pages de texte, sans dépendance. Police Helvetica, accents en WinAnsi.
export type Line = { text: string; bold?: boolean; size?: number; right?: string }

const PAGE = { width: 595, height: 842, margin: 56 }
const escape = (text: string) =>
  Buffer.from(
    text
      .replace(/[  ]/g, ' ')
      .replace(/’/g, "'")
      .replace(/[^\x20-\x7e -ÿ]/g, '?'),
    'latin1',
  )
    .toString('latin1')
    .replace(/[\\()]/g, '\\$&')

export function textPdf(lines: Line[]): Buffer {
  const pages: string[] = ['']
  let y = PAGE.height - PAGE.margin
  for (const { text, bold, size = 10, right } of lines) {
    const step = size * 1.8
    if (y - step < PAGE.margin) {
      pages.push('')
      y = PAGE.height - PAGE.margin
    }
    y -= step
    const at = (x: number, value: string) =>
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y.toFixed(1)} Td (${escape(value)}) Tj ET\n`
    pages[pages.length - 1] += at(PAGE.margin, text) + (right ? at(PAGE.width - PAGE.margin - 90, right) : '')
  }
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`
  // Objets : 1 catalogue, 2 pages, 3 et 4 polices, puis une paire page et contenu.
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica'),
    font('Helvetica-Bold'),
    ...pages.flatMap((content, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}endstream`,
    ]),
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(body, 'latin1')
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const start = Buffer.byteLength(body, 'latin1')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}
