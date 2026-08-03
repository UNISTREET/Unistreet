import { useQuery } from '@tanstack/react-query'
import { type Address } from 'viem'

interface DsPair {
  chainId: string
  baseToken?: { address?: string }
  priceUsd?: string
  liquidity?: { usd?: number }
}

// USD price for any ERC20 by address (DexScreener), so the launch page can price arbitrary pairing
// assets (WBTC/DOGE/SHIB/PEPE…) the admin added — not just the curated Ondo symbols.
export function useTokenPrices(addresses: Address[]) {
  const list = [...new Set(addresses.map((a) => a.toLowerCase()))].sort()
  const key = list.join(',')

  return useQuery({
    queryKey: ['token-usd', key],
    enabled: list.length > 0,
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: 1,
    queryFn: async (): Promise<Record<string, number>> => {
      if (!key) return {}
      const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${key}`, { headers: { accept: 'application/json' } })
      if (!res.ok) throw new Error(`dexscreener ${res.status}`)
      const json = (await res.json()) as { pairs?: DsPair[] }
      const pairs = json.pairs ?? []
      const out: Record<string, number> = {}
      for (const addr of list) {
        const best = pairs
          .filter((p) => p.chainId === 'ethereum' && p.baseToken?.address?.toLowerCase() === addr && p.priceUsd)
          .sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0]
        if (best?.priceUsd) out[addr] = Number(best.priceUsd)
      }
      return out
    },
  })
}
