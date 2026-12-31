// Ce que la plateforme sert vraiment, selon l'installation, le domaine réglé et les ports du proxy.
export type Address = { domain: string; appsDomain: string; email: string; closeDirect: boolean }
export type Proxy = { port: number; email: string }
type Effective = { publicUrl: string; appsDomain: string; proxyPort: number; acme: boolean; proxyPlatform: boolean }

/** Let's Encrypt et les navigateurs ne connaissent que les ports 80 et 443. */
export const isServed = (port: number) => port === 80

export function effectiveAddress(installed: Effective, saved: Address | null, proxy: Proxy | null): Effective {
  const proxyPort = proxy?.port ?? installed.proxyPort
  const live = !!saved && isServed(proxyPort)
  return {
    publicUrl: live ? `https://${saved.domain}` : installed.publicUrl,
    appsDomain: saved?.appsDomain ?? installed.appsDomain,
    proxyPort,
    acme: live || !!proxy?.email || installed.acme,
    proxyPlatform: live || installed.proxyPlatform,
  }
}
