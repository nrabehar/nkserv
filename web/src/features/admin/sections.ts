import { Boxes, Download, Globe, RefreshCw, ScrollText, Server, Users, Wallet } from 'lucide-react'

export const ADMIN_SECTIONS = [
  { slug: '', label: 'Utilisateurs', icon: Users },
  { slug: 'offres', label: 'Offres', icon: Boxes },
  { slug: 'serveurs', label: 'Serveurs', icon: Server },
  { slug: 'domaine', label: 'Domaine', icon: Globe },
  { slug: 'paiements', label: 'Paiements', icon: Wallet },
  { slug: 'mises-a-jour', label: 'Mises à jour', icon: RefreshCw },
  { slug: 'dokploy', label: 'Dokploy', icon: Download },
  { slug: 'journal', label: 'Journal', icon: ScrollText },
]
