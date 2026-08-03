import { useQuery } from '@tanstack/react-query'
import { WETH } from '../config/ondo'

interface DsPair {
  chainId: string
  baseToken?: { address?: string }
  quoteToken?: { symbol?: string }
  priceUsd?: string
  liquidity?: { usd?: number }
}

export function useEthPrice() {
  return useQuery({
    queryKey: ['eth-price'],
    refetchInterval: 60_000,
    staleTime: 30_000,
    queryFn: async (): Promise<number | undefined> => {
      const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${WETH}`, { headers: { accept: 'application/json' } })
      if (!res.ok) return undefined
      const json = (await res.json()) as { pairs?: DsPair[] }
      const good = (json.pairs ?? [])
        .filter((p) => p.chainId === 'ethereum'
          && p.baseToken?.address?.toLowerCase() === WETH.toLowerCase()
          && ['USDC', 'USDT', 'DAI'].includes((p.quoteToken?.symbol ?? '').toUpperCase()))
        .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
      return good[0]?.priceUsd ? Number(good[0].priceUsd) : undefined
    },
  })
}
