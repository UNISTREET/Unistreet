import type { Address } from 'viem'

const ZERO = '0x0000000000000000000000000000000000000000'
const DEAD = '0x000000000000000000000000000000000000dead'

type TransferLike = { transactionHash: string | null; args: { from?: Address; to?: Address; value?: bigint } }

// A routed swap's pool-boundary counterparty is frequently a PASS-THROUGH contract (DEX aggregator,
// MEV/arb bot, or an alt router) rather than the real trader — so attributing the trade to that
// immediate counterparty surfaced contracts instead of the wallet that actually traded. Resolve the
// real trader as the transaction's NET token endpoint: within the tx, the non-infra address that
// net-RECEIVED the tokens (a buy) or net-SENT them (a sell). Intermediaries receive and forward the
// same amount so they net to zero and drop out; only the wallet that truly gained/lost the position
// remains. Zero extra RPC — it reuses the Transfer logs already fetched, grouped by transaction.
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
