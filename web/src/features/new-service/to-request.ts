import type { ServiceKind } from '@/api/types'
import type { FormValues } from '@/components/common/Form'
import { parseEnv } from '@/lib/env-file'

const optionalNumber = (value?: string) => (value ? Number(value) : undefined)

/** Transforme les champs du formulaire en demande de création. */
export function toRequest(kind: ServiceKind, values: FormValues) {
  const { volume, volumeSizeMb, env, gitToken, cpu, memoryMb, port, ...rest } = values
  const sizeMb = optionalNumber(volumeSizeMb)
  return {
    ...rest,
    kind,
    cpu: optionalNumber(cpu),
    memoryMb: optionalNumber(memoryMb),
    port: optionalNumber(port),
    gitToken: gitToken || undefined,
    env: env ? parseEnv(env) : {},
    volumes: volume ? [{ name: 'data', path: volume, sizeMb }] : [],
    volumeSizeMb: sizeMb,
  }
}
