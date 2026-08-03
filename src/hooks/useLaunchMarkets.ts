import { useMemo } from 'react'
import { useReadContracts } from 'wagmi'
import type { Address } from 'viem'
import { erc20Abi } from '../abi/erc20'
import { stateViewAbi } from '../abi/stateView'
import { STATE_VIEW } from '../config/launchV4'
import { ONDO_ASSETS, USDC, WETH } from '../config/ondo'
import { poolIdFor, poolKeyFor, tokenPriceInPaired } from '../lib/pool'
import { useDexPrices } from './useDexPrices'
import { useEthPrice } from './useEthPrice'
import type { Launch } from './useLaunches'

const ondoByToken = Object.fromEntries(ONDO_ASSETS.map((a) => [a.token.toLowerCase(), a]))

export interface LaunchMarket {
  priceUsd?: number
  priceInPaired?: number
  fdv?: number
  liquidity?: bigint
  sqrtX96?: bigint
  pairedTicker: string
  pairedDecimals: number
  pairedUsd?: number
}

export function pairedInfo(paired: Address) {
  const a = paired.toLowerCase()
  if (a === WETH.toLowerCase()) return { ticker: 'ETH', decimals: 18 }
  if (a === USDC.address.toLowerCase()) return { ticker: 'USDC', decimals: 6 }
  const o = ondoByToken[a]
  return { ticker: o?.ticker ?? '?', decimals: 18 }
}

export function useLaunchMarkets(launches: Launch[]): Record<string, LaunchMarket> {
  const prices = useDexPrices()
  const ethPrice = useEthPrice().data

  const contracts = useMemo(
    () =>
      launches.flatMap((l) => {
        const id = poolIdFor(poolKeyFor(l.address, l.pairedStock))
        return [
          { address: STATE_VIEW, abi: stateViewAbi, functionName: 'getSlot0' as const, args: [id] as const },
          { address: STATE_VIEW, abi: stateViewAbi, functionName: 'getLiquidity' as const, args: [id] as const },
          { address: l.address, abi: erc20Abi, functionName: 'totalSupply' as const },
        ]
      }),
    [launches],
  )

  const reads = useReadContracts({ contracts, query: { enabled: launches.length > 0, refetchInterval: 8_000 } })

  return useMemo(() => {
    const pairedUsdOf = (paired: Address): number | undefined => {
      const a = paired.toLowerCase()
      if (a === WETH.toLowerCase()) return ethPrice
      if (a === USDC.address.toLowerCase()) return 1
      const o = ondoByToken[a]
      return o ? prices.data?.[o.symbol]?.price : undefined
    }

    const map: Record<string, LaunchMarket> = {}
    launches.forEach((l, i) => {
      const slot0 = reads.data?.[i * 3]?.result as readonly [bigint, number, number, number] | undefined
      const liquidity = reads.data?.[i * 3 + 1]?.result as bigint | undefined
      const supply = reads.data?.[i * 3 + 2]?.result as bigint | undefined
      const info = pairedInfo(l.pairedStock)
      const pu = pairedUsdOf(l.pairedStock)

      let priceInPaired: number | undefined
      let priceUsd: number | undefined
      let fdv: number | undefined
      const sqrtX96 = slot0?.[0]
      if (sqrtX96 && sqrtX96 > 0n) {
        priceInPaired = tokenPriceInPaired(sqrtX96, l.address, l.pairedStock, 18, info.decimals)
        if (pu !== undefined) {
          priceUsd = priceInPaired * pu
          if (supply) fdv = priceUsd * (Number(supply) / 1e18)
        }
      }
      map[l.address.toLowerCase()] = {
        priceUsd, priceInPaired, fdv, liquidity, sqrtX96,
        pairedTicker: info.ticker, pairedDecimals: info.decimals, pairedUsd: pu,
      }
    })
    return map
  }, [launches, reads.data, prices.data, ethPrice])
}
