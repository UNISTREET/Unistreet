import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLaunchMarkets } from './useLaunchMarkets'
import type { Launch } from './useLaunches'

export interface LaunchPrice {
  priceUsd?: number
  change24h?: number
  volume24h?: number
  liquidityUsd?: number
  fdv?: number
  pairedTicker: string
  pairAddress?: string
  poolCreatedAt?: number
}

interface DsPair {
  chainId: string
  dexId: string
  pairAddress: string
  baseToken?: { address?: string; symbol?: string }
  quoteToken?: { address?: string; symbol?: string }
  priceUsd?: string
  liquidity?: { usd?: number }
  volume?: { h24?: number }
  priceChange?: { h24?: number }
  fdv?: number
  pairCreatedAt?: number
}

// DexScreener prices for launched tokens, keyed by lowercased token address. Any quote asset is
// accepted (priceUsd is already USD), unlike the stables-only filter used for the Ondo catalog.
function useLaunchDex(launches: Launch[]) {
  const key = launches.map((l) => l.address.toLowerCase()).sort().join(',')
  return useQuery({
    queryKey: ['launch-dex', key],
    enabled: launches.length > 0,
    refetchInterval: 30_000,
    staleTime: 15_000,
    queryFn: async (): Promise<Record<string, LaunchPrice>> => {
      const list = launches.map((l) => l.address).join(',')
      const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${list}`, { headers: { accept: 'application/json' } })
      if (!res.ok) throw new Error(`dexscreener ${res.status}`)
      const json = (await res.json()) as { pairs?: DsPair[] }
      const pairs = json.pairs ?? []
      const out: Record<string, LaunchPrice> = {}
      for (const l of launches) {
        const a = l.address.toLowerCase()
        const tokenPairs = pairs
          .filter((p) => p.chainId === 'ethereum' && p.baseToken?.address?.toLowerCase() === a)
          .sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0]
        const launchPair = pairs
          .filter((p) =>
            p.chainId === 'ethereum'
            && p.baseToken?.address?.toLowerCase() === a
            && p.quoteToken?.address?.toLowerCase() === l.pairedStock.toLowerCase(),
          )
          .sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0]
        const best = launchPair ?? tokenPairs
        if (best) {
          const created = best.pairCreatedAt
          out[a] = {
            priceUsd: best.priceUsd ? Number(best.priceUsd) : undefined,
            change24h: best.priceChange?.h24,
            volume24h: best.volume?.h24,
            liquidityUsd: best.liquidity?.usd,
            fdv: best.fdv,
            pairedTicker: best.quoteToken?.symbol ?? '',
            pairAddress: best.pairAddress,
            poolCreatedAt: created ? Math.floor(created > 1_000_000_000_000 ? created / 1000 : created) : undefined,
          }
        }
      }
      return out
    },
  })
}

// Merged: DexScreener (rich: USD price, 24h change, volume, fdv) with an on-chain slot0 fallback
// so brand-new launches DexScreener hasn't indexed yet still show a price.
export function useLaunchPrices(launches: Launch[]): Record<string, LaunchPrice> {
  const dex = useLaunchDex(launches)
  const chain = useLaunchMarkets(launches)
  return useMemo(() => {
    const out: Record<string, LaunchPrice> = {}
    for (const l of launches) {
      const a = l.address.toLowerCase()
      const d = dex.data?.[a]
      const c = chain[a]
      out[a] = {
        priceUsd: c?.priceUsd ?? d?.priceUsd,
        change24h: d?.change24h,
        volume24h: d?.volume24h,
        liquidityUsd: d?.liquidityUsd,
        fdv: c?.fdv ?? d?.fdv,
        pairedTicker: c?.pairedTicker || d?.pairedTicker || '',
        pairAddress: d?.pairAddress,
        poolCreatedAt: d?.poolCreatedAt ?? l.createdAt,
      }
    }
    return out
  }, [launches, dex.data, chain])
}
