import { href } from '@/hooks/useRoute'

/** Change de compte : la page repart de zéro, pour que rien de l'autre compte ne reste affiché. */
export function switchAccount(...page: string[]) {
  window.location.hash = href(...page)
  window.location.reload()
}
