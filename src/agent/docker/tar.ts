/** Archive tar minimale, pour poser quelques fichiers dans un conteneur par l'API de Docker. */
export function tar(files: { path: string; content: string }[]): Buffer {
  const parts: Buffer[] = []
  for (const { path, content } of files) {
    const body = Buffer.from(content)
    const header = Buffer.alloc(512)
    const name = path.replace(/^\/+/, '')
    if (Buffer.byteLength(name) > 100) throw new Error(`Chemin trop long : ${path}`)
    const octal = (value: number, length: number) => value.toString(8).padStart(length - 1, '0') + '\0'
    header.write(name, 0)
    header.write(octal(0o644, 8), 100)
    header.write(octal(0, 8), 108)
    header.write(octal(0, 8), 116)
    header.write(octal(body.length, 12), 124)
    header.write(octal(Math.floor(Date.now() / 1000), 12), 136)
    header.write('        ', 148) // la somme se calcule avec des espaces à sa place
    header.write('0', 156)
    header.write('ustar\x0000', 257, 'latin1')
    header.write(
      header
        .reduce((total, byte) => total + byte, 0)
        .toString(8)
        .padStart(6, '0') + '\0 ',
      148,
    )
    parts.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512))
  }
  return Buffer.concat([...parts, Buffer.alloc(1024)])
}
