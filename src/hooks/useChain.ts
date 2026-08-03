import { useAccount } from 'wagmi'
import { mainnet } from '../config/chains'

export function useActiveChainId(): number {
  const { chainId } = useAccount()
  return chainId ?? mainnet.id
}

export const onMainnet = (chainId: number) => chainId === mainnet.id
