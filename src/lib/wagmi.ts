import { http, createConfig, fallback } from 'wagmi'
import type { Transport } from 'viem'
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

// RPC transport. Alchemy (the user's key) has the best rate limits + reliability for the app's
// HIGH-VOLUME reads — multicalls, slot0, quotes, balances, tx submission — so route everything there.
// BUT eth_getLogs is special: Alchemy caps its block RANGE (free tier = 10 blocks; even paid limits by
// range/result), useless for the token page's 45k-block historical scans. So route eth_getLogs to the
// keyless providers that still serve big ranges (Tenderly / OnFinality / MEV Blocker, drpc/0xrpc as
// tail), and send every OTHER method to Alchemy — falling back to that same pool if Alchemy errors.
// Override the Alchemy URL with VITE_ALCHEMY_RPC. NO batching (batch requests amplify throttling).
const ALCHEMY_RPC =
  (import.meta.env.VITE_ALCHEMY_RPC as string | undefined)?.trim()

const logsPool = fallback([
  http('https://gateway.tenderly.co/public/mainnet', { retryCount: 3, retryDelay: 400 }),
  http('https://eth.api.onfinality.io/public', { retryCount: 3, retryDelay: 400 }),
  http('https://rpc.mevblocker.io', { retryCount: 2, retryDelay: 400 }),
  http('https://eth.drpc.org', { retryCount: 2 }),
  http('https://0xrpc.io/eth', { retryCount: 2 }),
])
const alchemyTransport = ALCHEMY_RPC
  ? http(ALCHEMY_RPC, { retryCount: 2, retryDelay: 300 })
  : logsPool

const routedTransport: Transport = (opts) => {
  const alchemy = alchemyTransport(opts)
  const logs = logsPool(opts)
  const request = (async (args: { method: string; params?: unknown }, options?: unknown) => {
    if (args?.method === 'eth_getLogs') return logs.request(args as never, options as never)
    try {
      return await alchemy.request(args as never, options as never)
    } catch {
      return logs.request(args as never, options as never)
    }
  }) as typeof alchemy.request
  return { config: alchemy.config, request, value: alchemy.value }
}

export const wagmiConfig = createConfig({
  chains: [mainnet],
  connectors,
  transports: {
    [mainnet.id]: routedTransport,
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
