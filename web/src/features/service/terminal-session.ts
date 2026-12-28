import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { api } from '@/api/client'

const CHUNK = 4000
const encode = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
const decode = (base64: string) => Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))

/** Ouvre un terminal dans `element`. Renvoie la fonction de fermeture. */
export function openTerminalSession(element: HTMLElement, serviceId: string, unit: string, onClose: (reason: string) => void) {
  const terminal = new Terminal({
    fontSize: 13,
    fontFamily: "'Geist Mono Variable', Consolas, monospace",
    cursorBlink: true,
    theme: { background: '#0a0a0a' },
  })
  const fit = new FitAddon()
  terminal.loadAddon(fit)
  terminal.open(element)
  fit.fit()

  let socket: WebSocket | undefined
  let disposed = false
  const send = (message: object) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }
  const start = async () => {
    try {
      const { ticket } = await api.post<{ ticket: string }>(`/services/${serviceId}/terminal`, { unit })
      if (disposed) return
      socket = new WebSocket(`${window.location.origin.replace('http', 'ws')}/terminal`)
      socket.onopen = () => {
        send({ ticket, cols: terminal.cols, rows: terminal.rows })
        terminal.focus()
      }
      socket.onmessage = (event) => terminal.write(decode(event.data))
      socket.onclose = (event) => {
        if (!disposed) onClose(event.reason || 'Terminal fermé')
      }
    } catch (error) {
      if (!disposed) onClose((error as Error).message)
    }
  }
  terminal.onData((text) => {
    for (let offset = 0; offset < text.length; offset += CHUNK) send({ data: encode(text.slice(offset, offset + CHUNK)) })
  })
  terminal.onResize(({ cols, rows }) => send({ cols, rows }))
  const observer = new ResizeObserver(() => fit.fit())
  observer.observe(element)
  void start()

  return () => {
    disposed = true
    observer.disconnect()
    socket?.close()
    terminal.dispose()
  }
}
