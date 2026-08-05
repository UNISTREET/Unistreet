import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { usePublicClient, useWatchContractEvent } from 'wagmi'
import { erc20Abi, type Address } from 'viem'
import { POOL_MANAGER, POSITION_MANAGER, UNIVERSAL_ROUTER, PERMIT2 } from '../config/launchV4'
import { getAllFactories } from '../config/launchpad'
import { poolIdFor, poolKeyFor, tokenPriceInPaired } from '../lib/pool'
import { fetchLogsWindow, withTimeout } from '../lib/logs'
import { makeTraderResolver } from '../lib/traders'

const swapEvent = {
  type: 'event',
  name: 'Swap',
  inputs: [
    { name: 'id', type: 'bytes32', indexed: true },
    { name: 'sender', type: 'address', indexed: true },
    { name: 'amount0', type: 'int128', indexed: false },
    { name: 'amount1', type: 'int128', indexed: false },
    { name: 'sqrtPriceX96', type: 'uint160', indexed: false },
    { name: 'liquidity', type: 'uint128', indexed: false },
    { name: 'tick', type: 'int24', indexed: false },
    { name: 'fee', type: 'uint24', indexed: false },
  ],
} as const

const transferEvent = {
  type: 'event',
  name: 'Transfer',
  inputs: [
    { name: 'from', type: 'address', indexed: true },
    { name: 'to', type: 'address', indexed: true },
    { name: 'value', type: 'uint256', indexed: false },
  ],
} as const

const LOOKBACK = 45_000n
const CHUNK = 9_000n
const ZERO = '0x0000000000000000000000000000000000000000'
const DEAD = '0x000000000000000000000000000000000000dead'

export type TxnKind = 'buy' | 'sell' | 'burn'

export interface TxnRow {
  tx: string
  block: number
  logIndex: number
  kind: TxnKind
  trader?: Address
  tokenAmt: number
  usd?: number
  priceUsd?: number
  ts: number
}

export interface HolderRow {
  address: Address
  balance: bigint
  pct: number
  usd?: number
}

export interface TraderStat {
  address: Address
  buys: number
  sells: number
  txns: number
  boughtToken: number
  soldToken: number
  boughtUsd: number
  soldUsd: number
  balanceToken: number
  balanceUsd: number
  realizedPnl: number
  unrealizedPnl: number
  lastTs: number
}

export interface TokenMarket {
  series: { t: number; ts: number; priceUsd?: number; volumeUsd?: number }[]
  txns: TxnRow[]
  holders: HolderRow[]
  holderCount: number
  totalSupply: bigint
  traders: TraderStat[]
  change24h?: number
  latestPriceUsd?: number
  poolCreatedAt?: number
}

const EMPTY: TokenMarket = { series: [], txns: [], holders: [], holderCount: 0, totalSupply: 0n, traders: [] }

// Consolidates the whole token dashboard: swaps → price series, and the token's own Transfer events
// → per-txn trader attribution, holder balances, and per-trader aggregates. All on-chain, no backend.
export function useTokenMarket(
  token: Address,
  paired: Address,
  pairedDecimals: number,
  pairedUsd?: number,
  currentPriceUsd?: number,
) {
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const id = poolIdFor(poolKeyFor(token, paired))
  // Stable key: prices are read fresh inside the queryFn on each (45s / event-driven) refetch — keeping
  // them OUT of the key avoids re-running the heavy log sweep on every price tick and blanking the table.
  const queryKey = ['token-market', token, paired] as const
  const invalidate = () => void queryClient.invalidateQueries({ queryKey })

  useWatchContractEvent({ address: POOL_MANAGER, abi: [swapEvent], eventName: 'Swap', args: { id }, enabled: Boolean(publicClient), pollingInterval: 12_000, onLogs: invalidate })
  useWatchContractEvent({ address: token, abi: [transferEvent], eventName: 'Transfer', enabled: Boolean(publicClient), pollingInterval: 12_000, onLogs: invalidate })

  return useQuery({
    queryKey,
    enabled: Boolean(publicClient),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
    queryFn: async (): Promise<TokenMarket> => {
      if (!publicClient) return EMPTY
      const key = poolKeyFor(token, paired)
      const latest = await withTimeout(publicClient.getBlockNumber())
      const nowMs = Date.now()
      const tsOf = (b: bigint) => nowMs - Number(latest - b) * 12_000

      // 1) swaps + transfers + supply, fetched CONCURRENTLY. The two 45k-block log sweeps are the
      // dominant cost; overlapping them (instead of swaps-then-transfers) roughly halves the
      // time-to-render so the txn table appears fast and stays close to real time.
      const tokenIsC0 = key.currency0.toLowerCase() === token.toLowerCase()
      const [swapLogsRaw, transferLogsRaw, supplyRaw] = await Promise.all([
        fetchLogsWindow(latest, LOOKBACK, CHUNK, (from, to) =>
          publicClient.getLogs({ address: POOL_MANAGER, event: swapEvent, args: { id }, fromBlock: from, toBlock: to }),
        ),
        fetchLogsWindow(latest, LOOKBACK, CHUNK, (from, to) =>
          publicClient.getLogs({ address: token, event: transferEvent, fromBlock: from, toBlock: to }),
        ),
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'totalSupply' }).catch(() => 0n),
      ])
      const swapLogs = swapLogsRaw.sort((x, y) => Number(x.blockNumber - y.blockNumber))
      const totalSupply = (supplyRaw as bigint) || 1n
      const series: { t: number; ts: number; priceUsd?: number; volumeUsd?: number }[] = []
      for (const l of swapLogs) {
        const a = l.args as { amount0: bigint; amount1: bigint; sqrtPriceX96: bigint }
        const priceInPaired = tokenPriceInPaired(a.sqrtPriceX96, token, paired, 18, pairedDecimals)
        const priceUsd = pairedUsd !== undefined ? priceInPaired * pairedUsd : undefined
        const tokRaw = tokenIsC0 ? a.amount0 : a.amount1
        const tokAmt = Number(tokRaw < 0n ? -tokRaw : tokRaw) / 1e18
        series.push({ t: Number(l.blockNumber), ts: Math.floor(tsOf(l.blockNumber) / 1000), priceUsd, volumeUsd: priceUsd !== undefined ? tokAmt * priceUsd : undefined })
      }
      const priceUsdAt = (block: number): number | undefined => {
        let px: number | undefined
        for (const s of series) { if (s.t <= block) px = s.priceUsd; else break }
        return px ?? series[0]?.priceUsd
      }
      const latestPriceUsd = series.length ? series[series.length - 1].priceUsd : undefined
      const valuePx = currentPriceUsd ?? latestPriceUsd ?? 0

      // 2) transfers → txns (trader-attributed), holders, traders (already fetched above, in parallel)
      const transferLogs = transferLogsRaw.sort(
        (x, y) => Number(x.blockNumber - y.blockNumber) || Number((x.logIndex ?? 0n) - (y.logIndex ?? 0n)),
      )

      // pool age from the mint block, estimated from head (12s/block) — avoids an extra getBlock
      // round-trip on the critical path; a few-minutes drift is immaterial for a "created" label.
      let poolCreatedAt: number | undefined
      const mintLog = transferLogs.find((log) => (log.args as { from?: Address }).from?.toLowerCase() === ZERO)
      if (mintLog) poolCreatedAt = Math.floor(tsOf(mintLog.blockNumber) / 1000)

      // `infra` = addresses excluded from holders/traders. `venues` = the contracts a user's tokens
      // actually cross when trading (v4 pool + universal router). A buy/sell is ONLY a transfer to/from
      // a venue — so tokens received via the factory seed-buy or a wallet transfer cost NOTHING (like
      // DexScreener): selling them shows as pure profit, and a wallet can't "sell more than it bought".
      const infra = new Set(
        [POOL_MANAGER, POSITION_MANAGER, UNIVERSAL_ROUTER, PERMIT2, token, ...getAllFactories()].map((a) => a.toLowerCase()),
      )
      const venues = new Set([POOL_MANAGER, UNIVERSAL_ROUTER].map((a) => a.toLowerCase()))
      const isZero = (a: string) => a === ZERO || a === DEAD
      const resolveTrader = makeTraderResolver(transferLogs, infra)

      const txns: TxnRow[] = []
      const candidates = new Set<string>()
      for (const l of transferLogs) {
        const a = l.args as { from: Address; to: Address; value: bigint }
        const from = a.from.toLowerCase()
        const to = a.to.toLowerCase()
        if (!infra.has(from) && !isZero(from)) candidates.add(from)
        if (!infra.has(to) && !isZero(to)) candidates.add(to)

        const block = Number(l.blockNumber)
        const logIndex = Number(l.logIndex ?? 0n)
        const tokenAmt = Number(a.value) / 1e18
        const priceUsd = priceUsdAt(block)
        const usd = priceUsd !== undefined ? tokenAmt * priceUsd : undefined
        const base = { tx: l.transactionHash, block, logIndex, tokenAmt, priceUsd, usd, ts: tsOf(l.blockNumber) }

        if (isZero(to)) txns.push({ ...base, kind: 'burn' })
        else if (venues.has(from) && !infra.has(to)) txns.push({ ...base, kind: 'buy', trader: resolveTrader(l.transactionHash, true) ?? a.to })
        else if (venues.has(to) && !infra.has(from)) txns.push({ ...base, kind: 'sell', trader: resolveTrader(l.transactionHash, false) ?? a.from })
        // else: mint, factory seed transfer, wallet↔wallet, or infra↔infra — not a trade
      }

      // holders: balances of every non-infra address ever seen
      const addrs = [...candidates] as Address[]
      const balRes = await withTimeout(
        publicClient.multicall({
          contracts: addrs.map((a) => ({ address: token, abi: erc20Abi, functionName: 'balanceOf' as const, args: [a] as const })),
          allowFailure: true,
        }),
        15_000,
      )
      const balOf = new Map<string, bigint>()
      addrs.forEach((a, i) => balOf.set(a.toLowerCase(), balRes[i]?.status === 'success' ? (balRes[i].result as bigint) : 0n))

      const holders: HolderRow[] = addrs
        .map((address) => ({ address, balance: balOf.get(address.toLowerCase()) ?? 0n }))
        .filter((h) => h.balance > 0n)
        .sort((a, b) => (b.balance > a.balance ? 1 : -1))
        .map((h) => {
          const bt = Number(h.balance) / 1e18
          return { ...h, pct: Number((h.balance * 10000n) / totalSupply) / 100, usd: valuePx ? bt * valuePx : undefined }
        })

      // traders: aggregate buys/sells per address
      const tmap = new Map<string, TraderStat>()
      for (const t of txns) {
        if (t.kind === 'burn' || !t.trader) continue
        const k = t.trader.toLowerCase()
        let s = tmap.get(k)
        if (!s) {
          s = { address: t.trader, buys: 0, sells: 0, txns: 0, boughtToken: 0, soldToken: 0, boughtUsd: 0, soldUsd: 0, balanceToken: 0, balanceUsd: 0, realizedPnl: 0, unrealizedPnl: 0, lastTs: 0 }
          tmap.set(k, s)
        }
        s.txns++
        if (t.kind === 'buy') { s.buys++; s.boughtToken += t.tokenAmt; s.boughtUsd += t.usd ?? 0 }
        else { s.sells++; s.soldToken += t.tokenAmt; s.soldUsd += t.usd ?? 0 }
        if (t.ts > s.lastTs) s.lastTs = t.ts
      }
      const traders = [...tmap.values()]
        .map((s) => {
          const bt = Number(balOf.get(s.address.toLowerCase()) ?? 0n) / 1e18
          const avgBuy = s.boughtToken > 0 ? s.boughtUsd / s.boughtToken : 0
          s.balanceToken = bt
          s.balanceUsd = bt * valuePx
          // DexScreener model: realized = taken out on-DEX − paid in on-DEX (transfer/seed tokens
          // cost nothing → selling them is pure profit). Unrealized = holdings vs avg on-DEX buy.
          s.realizedPnl = s.soldUsd - s.boughtUsd
          s.unrealizedPnl = bt > 0 ? (valuePx - avgBuy) * bt : 0
          return s
        })
        .sort((a, b) => b.realizedPnl + b.unrealizedPnl - (a.realizedPnl + a.unrealizedPnl))

      txns.sort((a, b) => b.block - a.block || b.logIndex - a.logIndex)

      let change24h: number | undefined
      const dayAgoBlock = Number(latest) - 7200
      const ref = series.find((s) => s.t >= dayAgoBlock) ?? series[0]
      if (ref?.priceUsd && latestPriceUsd) change24h = ((latestPriceUsd - ref.priceUsd) / ref.priceUsd) * 100

      return {
        series,
        txns: txns.slice(0, 300),
        holders: holders.slice(0, 100),
        holderCount: holders.length,
        totalSupply,
        traders: traders.slice(0, 100),
        change24h,
        latestPriceUsd,
        poolCreatedAt,
      }
    },
  })
}
