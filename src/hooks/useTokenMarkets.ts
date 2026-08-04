import { useQuery } from '@tanstack/react-query'
import { type Address } from 'viem'
import type { DexData } from './useDexPrices'

export type TokenMarketData = DexData & { imageUrl?: string; symbol?: string; quoteAddress?: Address }

interface DsPair {
  chainId: string
  dexId: string
  labels?: string[]
  pairAddress: string
  baseToken?: { address?: string; symbol?: string }
  quoteToken?: { address?: string; symbol?: string }
  priceUsd?: string
  liquidity?: { usd?: number }
  volume?: { h24?: number }
  priceChange?: { h24?: number }
  info?: { imageUrl?: string }
}

// Full market data (price, 24h change, volume, liquidity, venue, logo) for ANY ERC20 by address via
// DexScreener — used to list the admin-added pairing assets (WBTC/DOGE/SHIB/PEPE…) alongside the
// curated Ondo markets. Best ethereum pair by liquidity, regardless of quote token.
export function useTokenMarkets(addresses: Address[]) {
  const list = [...new Set(addresses.map((a) => a.toLowerCase()))].sort()
  const key = list.join(',')

  return useQuery({
    queryKey: ['token-markets', key],
    enabled: list.length > 0,
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: 1,
    queryFn: async (): Promise<Record<string, TokenMarketData>> => {
      if (!key) return {}
      const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${key}`, { headers: { accept: 'application/json' } })
      if (!res.ok) throw new Error(`dexscreener ${res.status}`)
      const json = (await res.json()) as { pairs?: DsPair[] }
      const pairs = json.pairs ?? []
      const now = Date.now()
      const out: Record<string, TokenMarketData> = {}
      for (const addr of list) {
        const best = pairs
          .filter((p) => p.chainId === 'ethereum' && p.baseToken?.address?.toLowerCase() === addr && p.priceUsd)
          .sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0]
        if (best) {
          out[addr] = {
            price: best.priceUsd ? Number(best.priceUsd) : undefined,
            change24h: best.priceChange?.h24,
            volume24h: best.volume?.h24,
            liquidity: best.liquidity?.usd,
            dexId: best.dexId,
            version: (best.labels ?? []).join(','),
            quote: best.quoteToken?.symbol,
            quoteAddress: best.quoteToken?.address as Address | undefined,
            pairAddress: best.pairAddress,
            imageUrl: best.info?.imageUrl,
            symbol: best.baseToken?.symbol,
            updatedAt: now,
          }
        }
      }
      return out
    },
  })
}
