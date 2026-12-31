import { CircleCheck, LoaderCircle } from 'lucide-react'
import { useEffect } from 'react'
import { api } from '@/api/client'
import type { Domain } from '@/api/types'
import { SecretValue } from '@/components/common/SecretValue'
import { useResource } from '@/hooks/useResource'
import { notify } from '@/lib/feedback'

type Dns = { expected: string[]; current: string[]; points: boolean; proved: boolean; taken: boolean }

/** Ce qu'il reste à créer chez le fournisseur DNS. Relu tout seul : rien à venir vérifier. */
export function DnsSteps({ domain, reload }: { domain: Domain; reload: () => Promise<void> }) {
  const { data } = useResource<Dns>(`/domains/${domain.id}/dns`, 10_000)
  const ready = !!data?.proved && !data.taken && !domain.verified
  useEffect(() => {
    if (!ready) return
    void api
      .post(`/domains/${domain.id}/verify`)
      .then(() => notify(`${domain.hostname} est vérifié`))
      .then(reload, () => {})
  }, [ready, domain.id, domain.hostname, reload])
  if (!data || (domain.verified && data.points)) return null
  const elsewhere = !data.points && data.current.length > 0
  return (
    <div className="bg-muted/40 grid gap-4 rounded-lg border p-3 text-sm">
      <p>Chez votre fournisseur DNS, créez ces enregistrements. nkserv les relit tout seul.</p>
      {data.expected.map((address) => (
        <Step
          key={address}
          done={data.points}
          title={elsewhere ? `Mener au serveur (mène pour l’instant à ${data.current[0]})` : 'Mener au serveur'}
          type={address.includes(':') ? 'AAAA' : 'A'}
          name={domain.hostname}
          value={address}
        />
      ))}
      {domain.record && (
        <Step
          done={data.proved}
          title="Prouver que le domaine est à vous"
          type="TXT"
          name={domain.record.name}
          value={domain.record.value}
        />
      )}
      {data.taken && data.proved && (
        <p className="text-muted-foreground text-xs">
          Un autre compte utilise ce domaine. Cliquez sur « Vérifier » pour le reprendre.
        </p>
      )}
    </div>
  )
}

type StepProps = { done: boolean; title: string; type: string; name: string; value: string }

function Step({ done, title, type, name, value }: StepProps) {
  return (
    <div className="grid gap-1.5">
      <p className="flex items-center gap-2 font-medium">
        {done ? (
          <CircleCheck aria-label="Fait" className="text-success size-4 flex-none" />
        ) : (
          <LoaderCircle aria-label="En attente" className="text-muted-foreground size-4 flex-none animate-spin" />
        )}
        {title}
      </p>
      {!done && (
        <>
          <span className="text-muted-foreground text-xs">Type {type}, nom</span>
          <SecretValue value={name} label={`Nom de l'enregistrement ${type}`} />
          <span className="text-muted-foreground text-xs">Valeur</span>
          <SecretValue value={value} label={`Valeur de l'enregistrement ${type}`} />
        </>
      )}
    </div>
  )
}
