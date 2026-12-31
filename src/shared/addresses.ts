import { BlockList, isIP } from 'node:net'

const blocked = new BlockList()

for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(network, prefix, 'ipv4')

export function isPrivateAddress(ip: string): boolean {
  const mappedV4 = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1] ?? (isIP(ip) === 4 ? ip : null)
  if (mappedV4) return blocked.check(mappedV4, 'ipv4')
  return !/^[23]/.test(ip) || /^2002:|^2001:0{0,4}:|^64:ff9b/i.test(ip) // seules les adresses IPv6 publiques commencent par 2 ou 3
}
