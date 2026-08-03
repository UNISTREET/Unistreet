import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

const KEY = 'unistreet:disclaimer-v1'

const POINTS = [
  'unistreet is a permissionless, non-custodial interface to Uniswap on Ethereum. You trade straight from your own wallet — we never hold your funds or keys.',
  'Tokenized stocks are issued by Ondo and are intended for non-US persons. Nothing here is investment, legal, or tax advice.',
  'Tokens launched on unistreet are permissionless and community-created. They can be highly volatile or go to zero — always do your own research.',
  'Crypto trading carries the risk of total loss. You use unistreet at your own risk.',
]

export default function DisclaimerGate() {
  const [accepted, setAccepted] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return true
    }
  })

  if (accepted || typeof document === 'undefined') return null

  const accept = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* ignore */
    }
    setAccepted(true)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Disclaimer"
    >
      <div className="panel shadow-glow w-full sm:max-w-md p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-b-none sm:rounded-2xl">
        <div className="terminal-chip mb-1">▸ before you start</div>
        <h2 className="font-extrabold text-xl mb-4">A quick heads-up</h2>

        <ul className="space-y-3 mb-5">
          {POINTS.map((p, i) => (
            <li key={i} className="flex gap-2.5 text-sm text-hood-dim leading-relaxed">
              <span className="text-hood-accent font-mono shrink-0 mt-0.5">›</span>
              <span>{p}</span>
            </li>
          ))}
        </ul>

        <button onClick={accept} className="btn-primary w-full">
          I understand — continue
        </button>

        <p className="terminal-chip text-center mt-3">
          more in the{' '}
          <Link to="/about" onClick={accept} className="text-hood-accent hover:underline">
            about page
          </Link>
        </p>
      </div>
    </div>,
    document.body,
  )
}
