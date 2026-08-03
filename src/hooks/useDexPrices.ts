import { useQuery } from '@tanstack/react-query'
import { ONDO_ASSETS } from '../config/ondo'

const STABLE = ['USDC', 'USDT', 'DAI', 'USDON', 'USDG', 'FRAX', 'WETH', 'ETH']

export interface DexData {
  price?: number
  change24h?: number
  volume24h?: number
  liquidity?: number
  dexId?: string
  version?: string
  quote?: string
  pairAddress?: string
  updatedAt: number
}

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
}

export function useDexPrices() {
  return useQuery({
    queryKey: ['dex-prices'],
    refetchInterval: 30_000,
    staleTime: 15_000,
    queryFn: async (): Promise<Record<string, DexData>> => {
      const addrs = ONDO_ASSETS.map((a) => a.token).join(',')
      const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${addrs}`, {
        headers: { accept: 'application/json' },
      })
      if (!res.ok) throw new Error(`dexscreener ${res.status}`)
      const json = (await res.json()) as { pairs?: DsPair[] }
      const pairs = json.pairs ?? []
      const now = Date.now()
      const out: Record<string, DexData> = {}
      for (const a of ONDO_ASSETS) {
        const mine = pairs.filter(
          (p) => p.chainId === 'ethereum' && p.baseToken?.address?.toLowerCase() === a.token.toLowerCase(),
        )
        const good = mine
          .filter((p) => STABLE.includes((p.quoteToken?.symbol ?? '').toUpperCase()))
          .sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))
        const best = good[0]
        if (best) {
          out[a.symbol] = {
            price: best.priceUsd ? Number(best.priceUsd) : undefined,
            change24h: best.priceChange?.h24,
            volume24h: best.volume?.h24,
            liquidity: best.liquidity?.usd,
            dexId: best.dexId,
            version: (best.labels ?? []).join(','),
            quote: best.quoteToken?.symbol,
            pairAddress: best.pairAddress,
            updatedAt: now,
          }
        }
      }
      return out
    },
  })
}
