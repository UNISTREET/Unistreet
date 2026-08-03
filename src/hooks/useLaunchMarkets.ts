import { useMemo } from 'react'
import { useReadContracts } from 'wagmi'
import type { Address } from 'viem'
import { erc20Abi } from '../abi/erc20'
import { stateViewAbi } from '../abi/stateView'
import { STATE_VIEW } from '../config/launchV4'
import { ONDO_ASSETS, USDC, WETH } from '../config/ondo'
import { poolIdFor, poolKeyFor, tokenPriceInPaired } from '../lib/pool'
import { useDexPrices } from './useDexPrices'
import { useTokenPrices } from './useTokenPrices'
import { useEthPrice } from './useEthPrice'
import type { Launch } from './useLaunches'

const ondoByToken = Object.fromEntries(ONDO_ASSETS.map((a) => [a.token.toLowerCase(), a]))
const CURATED = new Set([WETH.toLowerCase(), USDC.address.toLowerCase(), ...ONDO_ASSETS.map((a) => a.token.toLowerCase())])

const metaAbi = [
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
] as const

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

  // Paired assets outside the curated set (WETH/USDC/Ondo) — e.g. tokens paired against PEPE/SHIB/WBTC
  // via the V2 registry. Price them by address (DexScreener) and read their symbol/decimals on-chain.
  const extraPaired = useMemo(
    () => [...new Set(launches.map((l) => l.pairedStock.toLowerCase()).filter((a) => !CURATED.has(a)))] as Address[],
    [launches],
  )
  const extraPrices = useTokenPrices(extraPaired)
  const metaReads = useReadContracts({
    contracts: extraPaired.flatMap((a) => [
      { address: a, abi: metaAbi, functionName: 'symbol' as const },
      { address: a, abi: metaAbi, functionName: 'decimals' as const },
    ]),
    query: { enabled: extraPaired.length > 0, staleTime: 300_000 },
  })
  const extraMeta = useMemo(() => {
    const m: Record<string, { ticker: string; decimals: number }> = {}
    extraPaired.forEach((a, i) => {
      const s = metaReads.data?.[i * 2]
      const d = metaReads.data?.[i * 2 + 1]
      m[a] = {
        ticker: s?.status === 'success' ? String(s.result) : `${a.slice(0, 6)}…`,
        decimals: d?.status === 'success' ? Number(d.result) : 18,
      }
    })
    return m
  }, [extraPaired, metaReads.data])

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
      if (o) return prices.data?.[o.symbol]?.price
      return extraPrices.data?.[a]
    }
    const infoOf = (paired: Address) => {
      const a = paired.toLowerCase()
      if (a === WETH.toLowerCase()) return { ticker: 'ETH', decimals: 18 }
      if (a === USDC.address.toLowerCase()) return { ticker: 'USDC', decimals: 6 }
      const o = ondoByToken[a]
      if (o) return { ticker: o.ticker, decimals: 18 }
      return extraMeta[a] ?? { ticker: '?', decimals: 18 }
    }

    const map: Record<string, LaunchMarket> = {}
    launches.forEach((l, i) => {
      const slot0 = reads.data?.[i * 3]?.result as readonly [bigint, number, number, number] | undefined
      const liquidity = reads.data?.[i * 3 + 1]?.result as bigint | undefined
      const supply = reads.data?.[i * 3 + 2]?.result as bigint | undefined
      const info = infoOf(l.pairedStock)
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
  }, [launches, reads.data, prices.data, ethPrice, extraPrices.data, extraMeta])
}
