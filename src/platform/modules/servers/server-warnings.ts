export function serverWarnings(info: any): string[] {
  if (!info.docker) return []
  return [
    !info.userns && 'Isolation des identifiants (userns-remap) inactive : ne pas ouvrir à des utilisateurs inconnus',
    info.storage !== 'overlay2' && 'Stockage sans quota strict : le disque est contrôlé après coup',
  ].filter((x) => x !== false)
}
