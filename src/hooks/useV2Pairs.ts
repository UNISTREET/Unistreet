import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import { type Address } from 'viem'
import { getV2FactoryAddress, launchpadV2Abi } from '../config/launchpad'
import { PAIR_ASSETS, type PairAsset } from '../config/ondo'

const metaAbi = [
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
] as const

// Known assets (WETH→ETH, USDC, Ondo stocks) keep their nice ticker/name/logo; anything else the admin
// added (WBTC/DOGE/SHIB/PEPE…) is labelled from its on-chain symbol/decimals.
const KNOWN = new Map(PAIR_ASSETS.map((p) => [p.token.toLowerCase(), p]))

export function useV2Pairs() {
  const publicClient = usePublicClient()
  const factory = getV2FactoryAddress()

  return useQuery({
    queryKey: ['v2-pair-registry', factory],
    enabled: Boolean(publicClient && factory),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
    queryFn: async (): Promise<PairAsset[]> => {
      if (!publicClient || !factory) return []
      const addrs = (await publicClient.readContract({ address: factory, abi: launchpadV2Abi, functionName: 'allPairTokens' })) as Address[]
      if (addrs.length === 0) return []
      const meta = await publicClient.multicall({
        contracts: addrs.flatMap((a) => [
          { address: a, abi: metaAbi, functionName: 'symbol' as const },
          { address: a, abi: metaAbi, functionName: 'decimals' as const },
        ]),
        allowFailure: true,
      })
      return addrs.map((token, i) => {
        const known = KNOWN.get(token.toLowerCase())
        if (known) return known
        const symRes = meta[i * 2]
        const decRes = meta[i * 2 + 1]
        const ticker = symRes?.status === 'success' ? String(symRes.result) : `${token.slice(0, 6)}…${token.slice(-4)}`
        const decimals = decRes?.status === 'success' ? Number(decRes.result) : 18
        return { key: token, ticker, name: ticker, token, decimals }
      })
    },
  })
}
