import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import type { Address } from 'viem'
import { quoterV2Abi } from '../abi/v3'
import { V3_QUOTER, V3_FEE_TIERS } from '../config/uniswapEth'
import { USDC } from '../config/ondo'
import { WETH, WETH_USDC_FEE, encodePath } from '../lib/v3route'

export type Cash = 'USDC' | 'ETH'

export interface TradeRoute {
  amountOut: bigint
  kind: 'single' | 'path'
  fee?: number
  path?: `0x${string}`
}

export function useTradeQuote(kind: 'buy' | 'sell', cash: Cash, token: Address | undefined, amountIn: bigint) {
  const publicClient = usePublicClient()
  return useQuery({
    queryKey: ['trade-quote', kind, cash, token, amountIn.toString()],
    enabled: Boolean(publicClient && token && amountIn > 0n),
    refetchInterval: 20_000,
    queryFn: async (): Promise<TradeRoute | null> => {
      const pc = publicClient!
      const t = token!

      const single = async (tokenIn: Address, tokenOut: Address): Promise<TradeRoute | null> => {
        let best: TradeRoute | null = null
        await Promise.all(
          V3_FEE_TIERS.map(async (fee) => {
            try {
              const { result } = await pc.simulateContract({
                address: V3_QUOTER, abi: quoterV2Abi, functionName: 'quoteExactInputSingle',
                args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }],
              })
              const out = result[0] as bigint
              if (out > 0n && (!best || out > best.amountOut)) best = { amountOut: out, kind: 'single', fee }
            } catch { /* no pool at this tier */ }
          }),
        )
        return best
      }

      const viaWeth = async (tokens: Address[]): Promise<TradeRoute | null> => {
        let best: TradeRoute | null = null
        await Promise.all(
          V3_FEE_TIERS.map(async (feeUT) => {
            const fees = tokens[0].toLowerCase() === WETH.toLowerCase() ? [WETH_USDC_FEE, feeUT] : [feeUT, WETH_USDC_FEE]
            const path = encodePath(tokens, fees)
            try {
              const { result } = await pc.simulateContract({
                address: V3_QUOTER, abi: quoterV2Abi, functionName: 'quoteExactInput', args: [path, amountIn],
              })
              const out = result[0] as bigint
              if (out > 0n && (!best || out > best.amountOut)) best = { amountOut: out, kind: 'path', path }
            } catch { /* no route at this tier */ }
          }),
        )
        return best
      }

      if (cash === 'USDC') {
        return kind === 'buy' ? single(USDC.address, t) : single(t, USDC.address)
      }
      return kind === 'buy' ? viaWeth([WETH, USDC.address, t]) : viaWeth([t, USDC.address, WETH])
    },
  })
}
