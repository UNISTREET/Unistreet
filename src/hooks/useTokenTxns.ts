import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { usePublicClient, useWatchContractEvent } from 'wagmi'
import { type Address } from 'viem'
import { POOL_MANAGER, POSITION_MANAGER, UNIVERSAL_ROUTER, PERMIT2 } from '../config/launchV4'
import { getAllFactories } from '../config/launchpad'
import { poolIdFor, poolKeyFor, tokenPriceInPaired } from '../lib/pool'
import { fetchLogsWindow, withTimeout } from '../lib/logs'
import { makeTraderResolver } from '../lib/traders'
import type { TxnRow } from './useTokenMarket'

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

const WINDOW = 45_000n
const CHUNK = 9_000n
const ZERO = '0x0000000000000000000000000000000000000000'
const DEAD = '0x000000000000000000000000000000000000dead'

interface TxnPage {
  txns: TxnRow[]
  fromBlock: number
  reachedLaunch: boolean
}

// Full trade history for a token's own Transfer events, paginated BACKWARD one block-window at a
// time: the first page is the most recent window (fast + real-time), and each older page is fetched
// on demand as the user scrolls the table. Pagination auto-stops once a window contains the mint
// (Transfer from 0x0 = launch) or reaches block 0, so it never scans before the token existed.
export function useTokenTxns(
  token: Address,
  paired: Address,
  pairedDecimals: number,
  pairedUsd?: number,
  currentPriceUsd?: number,
) {
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const id = poolIdFor(poolKeyFor(token, paired))
  const queryKey = ['token-txns', token, paired] as const
  const invalidate = () => void queryClient.invalidateQueries({ queryKey })

  // Only the live (first) page needs event-driven refresh; older history is immutable.
  useWatchContractEvent({ address: POOL_MANAGER, abi: [swapEvent], eventName: 'Swap', args: { id }, enabled: Boolean(publicClient), pollingInterval: 12_000, onLogs: invalidate })
  useWatchContractEvent({ address: token, abi: [transferEvent], eventName: 'Transfer', enabled: Boolean(publicClient), pollingInterval: 12_000, onLogs: invalidate })

  return useInfiniteQuery({
    queryKey,
    enabled: Boolean(publicClient),
    refetchInterval: 30_000,
    initialPageParam: null as bigint | null,
    getNextPageParam: (last: TxnPage) => (last.reachedLaunch || last.fromBlock <= 0 ? undefined : BigInt(last.fromBlock) - 1n),
    queryFn: async ({ pageParam }): Promise<TxnPage> => {
      if (!publicClient) return { txns: [], fromBlock: 0, reachedLaunch: true }
      const latest = await withTimeout(publicClient.getBlockNumber())
      const scanTo = pageParam ?? latest
      const from = scanTo > WINDOW ? scanTo - WINDOW : 0n
      const nowMs = Date.now()
      const tsOf = (b: bigint) => nowMs - Number(latest - b) * 12_000

      // swaps (for per-block price) + transfers (the trades), fetched concurrently
      const [swapLogs, transferLogs] = await Promise.all([
        fetchLogsWindow(scanTo, scanTo - from, CHUNK, (a, b) =>
          publicClient.getLogs({ address: POOL_MANAGER, event: swapEvent, args: { id }, fromBlock: a, toBlock: b }),
        ),
        fetchLogsWindow(scanTo, scanTo - from, CHUNK, (a, b) =>
          publicClient.getLogs({ address: token, event: transferEvent, fromBlock: a, toBlock: b }),
        ),
      ])

      const series: { t: number; priceUsd?: number }[] = swapLogs
        .sort((x, y) => Number(x.blockNumber - y.blockNumber))
        .map((l) => {
          const a = l.args as { sqrtPriceX96: bigint }
          const priceInPaired = tokenPriceInPaired(a.sqrtPriceX96, token, paired, 18, pairedDecimals)
          return { t: Number(l.blockNumber), priceUsd: pairedUsd !== undefined ? priceInPaired * pairedUsd : undefined }
        })
      const priceUsdAt = (block: number): number | undefined => {
        let px: number | undefined
        for (const s of series) { if (s.t <= block) px = s.priceUsd; else break }
        return px ?? currentPriceUsd ?? series[0]?.priceUsd
      }

      const infra = new Set(
        [POOL_MANAGER, POSITION_MANAGER, UNIVERSAL_ROUTER, PERMIT2, token, ...getAllFactories()].map((a) => a.toLowerCase()),
      )
      const venues = new Set([POOL_MANAGER, UNIVERSAL_ROUTER].map((a) => a.toLowerCase()))
      const isZero = (a: string) => a === ZERO || a === DEAD

      const sorted = transferLogs.sort(
        (x, y) => Number(x.blockNumber - y.blockNumber) || Number((x.logIndex ?? 0n) - (y.logIndex ?? 0n)),
      )
      const resolveTrader = makeTraderResolver(sorted, infra)
      let sawMint = false
      const txns: TxnRow[] = []
      for (const l of sorted) {
        const a = l.args as { from: Address; to: Address; value: bigint }
        const fromAddr = a.from.toLowerCase()
        const to = a.to.toLowerCase()
        if (fromAddr === ZERO) sawMint = true
        const block = Number(l.blockNumber)
        const tokenAmt = Number(a.value) / 1e18
        const priceUsd = priceUsdAt(block)
        const usd = priceUsd !== undefined ? tokenAmt * priceUsd : undefined
        const base = { tx: l.transactionHash, block, logIndex: Number(l.logIndex ?? 0n), tokenAmt, priceUsd, usd, ts: tsOf(l.blockNumber) }
        if (isZero(to)) txns.push({ ...base, kind: 'burn' })
        else if (venues.has(fromAddr) && !infra.has(to)) txns.push({ ...base, kind: 'buy', trader: resolveTrader(l.transactionHash, true) ?? a.to })
        else if (venues.has(to) && !infra.has(fromAddr)) txns.push({ ...base, kind: 'sell', trader: resolveTrader(l.transactionHash, false) ?? a.from })
      }
      txns.sort((x, y) => y.block - x.block || y.logIndex - x.logIndex)
      return { txns, fromBlock: Number(from), reachedLaunch: sawMint || from === 0n }
    },
  })
}
