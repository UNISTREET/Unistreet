import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useConnect, type Connector } from 'wagmi'
import { WalletIcon } from './walletLogos'

interface Props {
  open: boolean
  onClose: () => void
}

// Per-connector display + ordering. WalletConnect and Coinbase are the paths that work in a plain
// mobile browser (deeplink / QR / passkey), so on a phone they lead.
function describe(c: Connector) {
  if (c.type === 'metaMask')
    return { label: 'MetaMask', sub: 'Mobile app or extension', tag: 'mobile ✓', rank: 0.5 }
  if (c.type === 'walletConnect')
    return { label: 'WalletConnect', sub: 'Trust, Rainbow, Zerion & more', tag: 'scan / mobile', rank: 1 }
  if (c.type === 'coinbaseWallet' || c.id === 'coinbaseWalletSDK')
    return { label: 'Coinbase Wallet', sub: 'App or passkey smart wallet', tag: 'mobile ✓', rank: 2 }
  if (c.id === 'injected')
    return { label: 'Browser Wallet', sub: 'Injected provider', tag: 'detected ●', rank: 3 }
  return { label: c.name, sub: 'Detected in this browser', tag: 'detected ●', rank: 0 }
}

// Phones only. Desktop (incl. narrow desktop windows above this width) keeps the classic popup.
function useIsMobile() {
  const [m, setM] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

export default function WalletModal({ open, onClose }: Props) {
  const { connectors, connect, isPending, variables, isSuccess } = useConnect()
  const mobile = useIsMobile()

  const wallets = useMemo(() => {
    const has6963 = connectors.some((c) => c.type === 'injected' && c.id !== 'injected')
    const has6963MetaMask = connectors.some(
      (c) => c.type === 'injected' && c.id !== 'injected' && /meta\s*mask/i.test(c.name),
    )
    const hasInjectedProvider =
      typeof window !== 'undefined' && Boolean((window as { ethereum?: unknown }).ethereum)

    // Drop the generic injected shim when a specific (EIP-6963) wallet is present, or when there's
    // no injected provider at all (a normal phone browser) — it would only error on tap. And when
    // the MetaMask extension is already detected, hide the MetaMask SDK entry to avoid a duplicate.
    const list = connectors.filter((c) => {
      if (c.id === 'injected') return hasInjectedProvider && !has6963
      if (c.type === 'metaMask' && has6963MetaMask) return false
      return true
    })

    return list
      .map((c) => ({ c, d: describe(c) }))
      .sort((a, b) => {
        // On mobile, WalletConnect/Coinbase lead; on desktop, detected extensions lead.
        const ra = mobile && a.d.rank === 0 ? 4 : a.d.rank
        const rb = mobile && b.d.rank === 0 ? 4 : b.d.rank
        return ra - rb
      })
  }, [connectors, mobile])

  useEffect(() => {
    if (isSuccess && open) onClose()
  }, [isSuccess, open, onClose])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  const pendingId = isPending ? (variables?.connector as Connector | undefined)?.id : undefined

  const iconSize = mobile ? 'w-9 h-9' : 'w-8 h-8'

  const rows = (
    <div className="space-y-1.5">
      {wallets.map(({ c, d }) => (
        <button
          key={c.uid}
          disabled={isPending}
          onClick={() => connect({ connector: c })}
          className="w-full flex items-center gap-3 px-3 py-3 rounded-xl border border-hood-line hover:border-hood-green hover:bg-hood-green/5 transition-all text-left disabled:opacity-50"
        >
          <WalletIcon connector={c} label={d.label} className={`${iconSize} shrink-0`} />
          {mobile ? (
            <div className="min-w-0">
              <div className="font-semibold text-sm leading-tight">{d.label}</div>
              <div className="terminal-chip truncate">{d.sub}</div>
            </div>
          ) : (
            <span className="font-semibold text-sm">{d.label}</span>
          )}
          <span className="ml-auto shrink-0 font-mono text-xs text-hood-dim">
            {pendingId === c.id ? 'connecting…' : d.tag}
          </span>
        </button>
      ))}
    </div>
  )

  const empty = (
    <div className="text-center py-6">
      <div className="font-mono text-3xl mb-3 text-hood-faint">∅</div>
      <p className="text-sm text-hood-dim mb-4">No wallet available in this browser.</p>
      <a
        href="https://metamask.io/download/"
        target="_blank"
        rel="noreferrer"
        className="btn-ghost text-sm inline-block"
      >
        Install MetaMask ↗
      </a>
    </div>
  )

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex justify-center bg-black/70 backdrop-blur-sm ${
        mobile ? 'items-end' : 'items-center p-4'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Connect a wallet"
    >
      <div
        className={`panel shadow-glow ${
          mobile
            ? 'w-full p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] rounded-b-none'
            : 'w-full max-w-sm p-5'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="terminal-chip">▸ connect</div>
            <h2 className="font-extrabold text-lg">Choose a wallet</h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-hood-line font-mono text-hood-dim hover:border-hood-green hover:text-hood-accent transition-colors"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {wallets.length === 0 ? empty : rows}
      </div>
    </div>,
    document.body,
  )
}
