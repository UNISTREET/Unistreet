import { http, createConfig, fallback } from 'wagmi'
import { mainnet } from 'viem/chains'
import { injected, walletConnect, coinbaseWallet, metaMask } from 'wagmi/connectors'

const APP_NAME = 'unistreet'
const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://unistreet.app'
const appIcon = `${appUrl}/logo.png`

// WalletConnect needs a free projectId (cloud.reown.com). Only wire the connector when a real
// 32-hex id is present so a blank/placeholder never breaks connect — Coinbase + in-wallet
// browsers still connect on mobile without it.
const rawWc = (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined)?.trim()
const wcProjectId = rawWc && /^[0-9a-fA-F]{32}$/.test(rawWc) ? rawWc : undefined

export const walletConnectEnabled = Boolean(wcProjectId)

const connectors = [
  injected({ shimDisconnect: true }),
  // Deeplinks into the MetaMask mobile app (no projectId needed) — covers the #1 wallet on phones.
  metaMask({ dappMetadata: { name: APP_NAME, url: appUrl } }),
  coinbaseWallet({ appName: APP_NAME, appLogoUrl: appIcon, preference: 'all' }),
  ...(wcProjectId
    ? [
        walletConnect({
          projectId: wcProjectId,
          showQrModal: true,
          metadata: {
            name: APP_NAME,
            description: 'Trade tokenized US stocks on Ethereum.',
            url: appUrl,
            icons: [appIcon],
          },
        }),
      ]
    : []),
]

export const wagmiConfig = createConfig({
  chains: [mainnet],
  connectors,
  transports: {
    // Order matters: the token page reads pool/transfer logs via eth_getLogs, and most free RPCs
    // BLOCK ranged getLogs without an API key (publicnode/ankr/llamarpc/cloudflare all reject it).
    // drpc.org + 0xrpc.io serve ranged getLogs keyless. NO batching — batch requests amplify their
    // transient "no available upstreams" throttling; individual calls with retries are far steadier.
    [mainnet.id]: fallback([
      http('https://eth.drpc.org', { retryCount: 3, retryDelay: 400 }),
      http('https://0xrpc.io/eth', { retryCount: 3, retryDelay: 400 }),
      http('https://ethereum-rpc.publicnode.com', { retryCount: 2 }),
      http('https://eth.llamarpc.com', { retryCount: 2 }),
    ]),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
