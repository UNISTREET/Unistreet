import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { usePublicClient, useWatchContractEvent } from 'wagmi'
import { erc20Abi, type Address } from 'viem'
import { POOL_MANAGER } from '../config/launchV4'
import { poolIdFor, poolKeyFor, tokenPriceInPaired } from '../lib/pool'
import { fetchLogsWindow, withTimeout } from '../lib/logs'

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

// Lighter window than the full market hook (this only feeds the chart, which cares about recent price
// action). Fewer chunks → the chart renders in a fraction of the time on rate-limited RPCs.
const LOOKBACK = 27_000n
const CHUNK = 9_000n

export interface ChartPoint {
  t: number
  ts: number
  priceUsd?: number
  volumeUsd?: number
}

export interface PoolChart {
  series: ChartPoint[]
  totalSupply: bigint
  latestPriceUsd?: number
  change24h?: number
}

// A fast, swaps-only chart source: it does NOT wait for the token's transfer sweep + holder multicall
// (which the txns/holders/traders tabs need) — so the price chart is not blocked by the tab data.
export function usePoolChart(token: Address, paired: Address, pairedDecimals: number, pairedUsd?: number) {
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const id = poolIdFor(poolKeyFor(token, paired))
  const queryKey = ['pool-chart', token, paired] as const

  useWatchContractEvent({
    address: POOL_MANAGER,
    abi: [swapEvent],
    eventName: 'Swap',
    args: { id },
    enabled: Boolean(publicClient),
    pollingInterval: 12_000,
    onLogs: () => void queryClient.invalidateQueries({ queryKey }),
  })

  return useQuery({
    queryKey,
    enabled: Boolean(publicClient),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
    queryFn: async (): Promise<PoolChart> => {
      if (!publicClient) return { series: [], totalSupply: 0n }
      const key = poolKeyFor(token, paired)
      const tokenIsC0 = key.currency0.toLowerCase() === token.toLowerCase()
      const latest = await withTimeout(publicClient.getBlockNumber())
      const nowMs = Date.now()
      const tsOf = (b: bigint) => nowMs - Number(latest - b) * 12_000

      // swaps + supply in parallel; nothing else blocks the chart
      const [swapLogs, supply] = await Promise.all([
        fetchLogsWindow(latest, LOOKBACK, CHUNK, (from, to) =>
          publicClient.getLogs({ address: POOL_MANAGER, event: swapEvent, args: { id }, fromBlock: from, toBlock: to }),
        ),
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'totalSupply' }).catch(() => 0n) as Promise<bigint>,
      ])

      const sorted = swapLogs.sort((x, y) => Number(x.blockNumber - y.blockNumber))
      const series: ChartPoint[] = []
      for (const l of sorted) {
        const a = l.args as { amount0: bigint; amount1: bigint; sqrtPriceX96: bigint }
        const priceInPaired = tokenPriceInPaired(a.sqrtPriceX96, token, paired, 18, pairedDecimals)
        const priceUsd = pairedUsd !== undefined ? priceInPaired * pairedUsd : undefined
        const tokRaw = tokenIsC0 ? a.amount0 : a.amount1
        const tokAmt = Number(tokRaw < 0n ? -tokRaw : tokRaw) / 1e18
        series.push({ t: Number(l.blockNumber), ts: Math.floor(tsOf(l.blockNumber) / 1000), priceUsd, volumeUsd: priceUsd !== undefined ? tokAmt * priceUsd : undefined })
      }

      const latestPriceUsd = series.length ? series[series.length - 1].priceUsd : undefined
      let change24h: number | undefined
      const dayAgoBlock = Number(latest) - 7200
      const ref = series.find((s) => s.t >= dayAgoBlock) ?? series[0]
      if (ref?.priceUsd && latestPriceUsd) change24h = ((latestPriceUsd - ref.priceUsd) / ref.priceUsd) * 100

      return { series, totalSupply: supply || 1n, latestPriceUsd, change24h }
    },
  })
}
