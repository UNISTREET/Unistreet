import type { Address } from 'viem'

const ZERO = '0x0000000000000000000000000000000000000000'
const DEAD = '0x000000000000000000000000000000000000dead'

type TransferLike = { transactionHash: string | null; args: { from?: Address; to?: Address; value?: bigint } }

export function makeTraderResolver(logs: TransferLike[], infra: Set<string>) {
  const netByTx = new Map<string, Map<string, bigint>>()
  for (const l of logs) {
    const tx = l.transactionHash
    if (!tx) continue
    let net = netByTx.get(tx)
    if (!net) {
      net = new Map()
      netByTx.set(tx, net)
    }
    const from = l.args.from?.toLowerCase()
    const to = l.args.to?.toLowerCase()
    const v = l.args.value
    if (!from || !to || v === undefined) continue
    net.set(from, (net.get(from) ?? 0n) - v)
    net.set(to, (net.get(to) ?? 0n) + v)
  }
  return (tx: string | null, wantReceiver: boolean): Address | undefined => {
    if (!tx) return undefined
    const net = netByTx.get(tx)
    if (!net) return undefined
    let best: string | undefined
    let bestScore = 0n
    for (const [addr, val] of net) {
      if (addr === ZERO || addr === DEAD || infra.has(addr)) continue
      const score = wantReceiver ? val : -val
      if (score > bestScore) {
        bestScore = score
        best = addr
      }
    }
    return best as Address | undefined
  }
}
