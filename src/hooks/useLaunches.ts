import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import type { Address } from 'viem'
import { getAllFactories, launchpadFactoryAbi } from '../config/launchpad'

const launchMetaAbi = [
  { type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  {
    type: 'function', name: 'meta', stateMutability: 'view', inputs: [],
    outputs: [{ type: 'string' }, { type: 'string' }, { type: 'string' }, { type: 'string' }, { type: 'address' }],
  },
] as const

export interface Launch {
  address: Address
  name: string
  symbol: string
  description: string
  image: string
  website: string
  twitter: string
  pairedStock: Address
  creator?: Address
  createdAt?: number
  launchOrder?: number
}

export function useLaunches() {
  const publicClient = usePublicClient()
  return useQuery({
    queryKey: ['launches'],
    enabled: Boolean(publicClient),
    refetchInterval: 60_000,
    queryFn: async (): Promise<Launch[]> => {
      if (!publicClient) return []

      // Canonical source: every known factory's on-chain registry (legacy + auto), so all launches
      // show in any browser regardless of which factory minted them.
      const onchain: string[] = []
      const factoryByToken = new Map<string, Address>()
      const launchOrderByToken = new Map<string, number>()
      const factories = getAllFactories()
      for (const [factoryIndex, factory] of factories.entries()) {
        try {
          const list = (await publicClient.readContract({ address: factory, abi: launchpadFactoryAbi, functionName: 'allLaunches' })) as readonly Address[]
          for (const [launchIndex, a] of list.entries()) {
            const token = a.toLowerCase()
            onchain.push(token)
            if (!factoryByToken.has(token)) {
              factoryByToken.set(token, factory)
              launchOrderByToken.set(token, (factories.length - factoryIndex) * 1_000_000 + launchIndex)
            }
          }
        } catch { /* not a factory / not deployed */ }
      }

      // Merge with locally-recorded launches (immediate feedback right after launching).
      let stored: { address?: string; createdAt?: number }[] = []
      try {
        stored = JSON.parse(localStorage.getItem('unistreet:launches') || '[]')
      } catch {
        stored = []
      }
      const addrs = [...new Set([...onchain, ...stored.map((s) => s.address?.toLowerCase()).filter(Boolean)])] as string[]
      if (!addrs.length) return []
      const storedByAddress = new Map(stored.map((item) => [item.address?.toLowerCase(), item]))

      const rows = await Promise.all(
        addrs.map(async (addr): Promise<Launch | undefined> => {
          try {
            const a = addr as Address
            const factory = factoryByToken.get(addr)
            const [res, creator] = await Promise.all([
              publicClient.multicall({
                contracts: [
                  { address: a, abi: launchMetaAbi, functionName: 'name' },
                  { address: a, abi: launchMetaAbi, functionName: 'symbol' },
                  { address: a, abi: launchMetaAbi, functionName: 'meta' },
                ],
                allowFailure: true,
              }),
              factory
                ? publicClient.readContract({ address: factory, abi: launchpadFactoryAbi, functionName: 'launcherOf', args: [a] }).catch(() => undefined)
                : Promise.resolve(undefined),
            ])
            const name = res[0].status === 'success' ? (res[0].result as string) : ''
            const symbol = res[1].status === 'success' ? (res[1].result as string) : ''
            const m = res[2].status === 'success'
              ? (res[2].result as readonly [string, string, string, string, Address])
              : (['', '', '', '', '0x0000000000000000000000000000000000000000'] as const)
            return {
              address: a,
              name,
              symbol,
              description: m[0],
              image: m[1],
              website: m[2],
              twitter: m[3],
              pairedStock: m[4] as Address,
              creator,
              createdAt: storedByAddress.get(addr)?.createdAt,
              launchOrder: launchOrderByToken.get(addr),
            } satisfies Launch
          } catch {
            return undefined
          }
        }),
      )
      return rows.filter((row): row is Launch => Boolean(row))
    },
  })
}
