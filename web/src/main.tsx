import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { queryClient } from './api/query-client.ts'
import { App } from './App.tsx'
import { initTheme } from './hooks/useTheme.ts'
import './styles.css'

initTheme()

// Après une mise à jour de nkserv, un onglet resté ouvert demande des fichiers qui n'existent plus : on le recharge, une fois.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('nkserv-rechargement') ?? 0)
  if (Date.now() - last < 60_000) return
  event.preventDefault()
  sessionStorage.setItem('nkserv-rechargement', String(Date.now()))
  location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
