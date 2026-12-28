import { useEffect, useState } from 'react'

const MAX_LINES = 3000
const FLUSH_MS = 200

/** Suit un journal en direct. Les lignes sont regroupées pour limiter les affichages. */
export function useLogStream(path: string) {
  const [lines, setLines] = useState<string[]>([])
  const [status, setStatus] = useState('Connexion…')

  useEffect(() => {
    let buffer: string[] = []
    let restarted = true
    const source = new EventSource(`/api${path}`)
    source.onopen = () => {
      buffer = []
      restarted = true // le serveur renvoie le journal depuis le début
      setStatus('En direct')
    }
    source.onmessage = (event) => buffer.push(JSON.parse(event.data))
    source.addEventListener('end', () => {
      source.close()
      setStatus('Terminé')
    })
    source.onerror = () => setStatus(source.readyState === EventSource.CLOSED ? 'Terminé' : 'Reconnexion…')

    const timer = setInterval(() => {
      if (!buffer.length) return
      const received = buffer
      const reset = restarted
      buffer = []
      restarted = false
      setLines((previous) => [...(reset ? [] : previous), ...received].slice(-MAX_LINES))
    }, FLUSH_MS)
    return () => {
      source.close()
      clearInterval(timer)
    }
  }, [path])

  return { lines, status }
}
