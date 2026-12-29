import { formatMb } from '@/lib/format'
import { COMPOSE_TEMPLATES, ENGINES, IMAGE_PRESETS } from './presets.ts'

export type Template = { key: string; label: string; name: string; detail: string } & (
  | { kind: 'database'; engine: string }
  | { kind: 'image'; image: string; port: number; memoryMb: number; volume: string }
  | { kind: 'compose'; text: string }
)

export const TEMPLATES: Template[] = [
  ...ENGINES.map((engine) => ({
    key: engine.value,
    kind: 'database' as const,
    engine: engine.value,
    label: engine.label,
    name: engine.value,
    detail: 'Mot de passe généré',
  })),
  ...IMAGE_PRESETS.map((preset) => ({
    ...preset,
    key: preset.image,
    kind: 'image' as const,
    detail: formatMb(preset.memoryMb),
  })),
  // Un fichier qui construit depuis un dépôt se règle dans le service, pas depuis un modèle.
  ...COMPOSE_TEMPLATES.filter((template) => !/^\s+build\s*:/m.test(template.text)).map((template) => ({
    key: template.label,
    kind: 'compose' as const,
    text: template.text,
    label: template.label,
    name: template.label.split(/[ (]/)[0]!.toLowerCase(),
    detail: 'Plusieurs conteneurs',
  })),
]
