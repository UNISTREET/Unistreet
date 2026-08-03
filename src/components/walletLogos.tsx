import type { Connector } from 'wagmi'

function MetaMaskMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 318.6 318.6" className={className} aria-hidden xmlns="http://www.w3.org/2000/svg">
      <rect width="318.6" height="318.6" rx="72" fill="#fff" />
      <g strokeLinecap="round" strokeLinejoin="round">
        <polygon fill="#E2761B" stroke="#E2761B" points="274.1,35.5 174.6,109.4 193,65.8" />
        <polygon fill="#E4761B" stroke="#E4761B" points="44.4,35.5 143.1,110.1 125.6,65.8" />
        <polygon fill="#E4761B" stroke="#E4761B" points="238.3,206.8 211.8,247.4 268.5,263 284.8,207.7" />
        <polygon fill="#E4761B" stroke="#E4761B" points="33.9,207.7 50.1,263 106.8,247.4 80.3,206.8" />
        <polygon fill="#E4761B" stroke="#E4761B" points="103.6,138.2 87.8,162.1 144.1,164.6 142.1,104.1" />
        <polygon fill="#E4761B" stroke="#E4761B" points="214.9,138.2 175.9,103.4 174.6,164.6 230.8,162.1" />
        <polygon fill="#E4761B" stroke="#E4761B" points="106.8,247.4 140.6,230.9 111.4,208.1" />
        <polygon fill="#E4761B" stroke="#E4761B" points="177.9,230.9 211.8,247.4 207.1,208.1" />
        <polygon fill="#D7C1B3" stroke="#D7C1B3" points="211.8,247.4 177.9,230.9 180.6,253 180.3,262.3" />
        <polygon fill="#D7C1B3" stroke="#D7C1B3" points="106.8,247.4 138.3,262.3 138.1,253 140.6,230.9" />
        <polygon fill="#233447" stroke="#233447" points="138.8,193.5 110.6,185.2 130.5,176.1" />
        <polygon fill="#233447" stroke="#233447" points="179.7,193.5 188,176.1 208,185.2" />
        <polygon fill="#CD6116" stroke="#CD6116" points="106.8,247.4 111.6,206.8 80.3,207.7" />
        <polygon fill="#CD6116" stroke="#CD6116" points="207,206.8 211.8,247.4 238.3,207.7" />
        <polygon fill="#CD6116" stroke="#CD6116" points="230.8,162.1 174.6,164.6 179.8,193.5 188.1,176.1 208.1,185.2" />
        <polygon fill="#CD6116" stroke="#CD6116" points="110.6,185.2 130.6,176.1 138.8,193.5 144.1,164.6 87.8,162.1" />
        <polygon fill="#E4751F" stroke="#E4751F" points="87.8,162.1 111.4,208.1 110.6,185.2" />
        <polygon fill="#E4751F" stroke="#E4751F" points="208.1,185.2 207.1,208.1 230.8,162.1" />
        <polygon fill="#E4751F" stroke="#E4751F" points="144.1,164.6 138.8,193.5 145.4,227.6 146.9,182.7" />
        <polygon fill="#E4751F" stroke="#E4751F" points="174.6,164.6 171.9,182.6 173.1,227.6 179.8,193.5" />
        <polygon fill="#F6851B" stroke="#F6851B" points="179.8,193.5 173.1,227.6 177.9,230.9 207.1,208.1 208.1,185.2" />
        <polygon fill="#F6851B" stroke="#F6851B" points="110.6,185.2 111.4,208.1 140.6,230.9 145.4,227.6 138.8,193.5" />
        <polygon fill="#C0AD9E" stroke="#C0AD9E" points="180.3,262.3 180.6,253 178.1,250.8 140.4,250.8 138.1,253 138.3,262.3 106.8,247.4 117.8,256.4 140.1,271.9 178.4,271.9 200.8,256.4 211.8,247.4" />
        <polygon fill="#161616" stroke="#161616" points="177.9,230.9 173.1,227.6 145.4,227.6 140.6,230.9 138.1,253 140.4,250.8 178.1,250.8 180.6,253" />
        <polygon fill="#763D16" stroke="#763D16" points="278.3,114.2 286.8,73.4 274.1,35.5 177.9,106.9 214.9,138.2 267.2,153.5 278.8,140 273.8,136.4 281.8,129.1 275.6,124.3 283.6,118.2" />
        <polygon fill="#763D16" stroke="#763D16" points="31.8,73.4 40.3,114.2 34.9,118.2 42.9,124.3 36.8,129.1 44.8,136.4 39.8,140 51.3,153.5 103.6,138.2 140.6,106.9 44.4,35.5" />
        <polygon fill="#F6851B" stroke="#F6851B" points="267.2,153.5 214.9,138.2 230.8,162.1 207.1,208.1 238.3,207.7 284.8,207.7" />
        <polygon fill="#F6851B" stroke="#F6851B" points="103.6,138.2 51.3,153.5 33.9,207.7 80.3,207.7 111.4,208.1 87.8,162.1" />
        <polygon fill="#F6851B" stroke="#F6851B" points="174.6,164.6 177.9,106.9 193.1,65.8 125.6,65.8 140.6,106.9 144.1,164.6 145.3,182.8 145.4,227.6 173.1,227.6 173.3,182.8" />
      </g>
    </svg>
  )
}

function WalletConnectMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="8" fill="#3396FF" />
      <path
        d="M9.58 12.49a9.06 9.06 0 0 1 12.84 0l.43.42a.44.44 0 0 1 0 .63l-1.46 1.43a.23.23 0 0 1-.32 0l-.59-.58a6.32 6.32 0 0 0-8.96 0l-.63.62a.23.23 0 0 1-.32 0l-1.46-1.43a.44.44 0 0 1 0-.63zM24.9 14.8l1.3 1.27a.44.44 0 0 1 0 .63l-5.86 5.74a.46.46 0 0 1-.64 0l-4.16-4.08a.11.11 0 0 0-.16 0l-4.16 4.08a.46.46 0 0 1-.64 0L4.72 16.7a.44.44 0 0 1 0-.63l1.3-1.27a.46.46 0 0 1 .64 0l4.16 4.08a.11.11 0 0 0 .16 0l4.16-4.08a.46.46 0 0 1 .64 0l4.16 4.08a.11.11 0 0 0 .16 0l4.16-4.08a.46.46 0 0 1 .64 0z"
        fill="#fff"
      />
    </svg>
  )
}

function CoinbaseMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="8" fill="#0052FF" />
      <circle cx="16" cy="16" r="8.5" fill="#fff" />
      <rect x="12.6" y="12.6" width="6.8" height="6.8" rx="1.6" fill="#0052FF" />
    </svg>
  )
}

function brandMark(c: Connector) {
  if (c.type === 'metaMask') return MetaMaskMark
  if (c.type === 'walletConnect') return WalletConnectMark
  if (c.type === 'coinbaseWallet' || c.id === 'coinbaseWalletSDK') return CoinbaseMark
  return null
}

// The wallet's own icon (EIP-6963 wallets ship one) wins; otherwise draw the brand mark for the
// programmatic connectors (which don't); otherwise fall back to the first letter.
export function WalletIcon({
  connector,
  label,
  className,
}: {
  connector: Connector
  label: string
  className?: string
}) {
  if (connector.icon) return <img src={connector.icon} alt="" className={`${className} rounded-lg`} />
  const Mark = brandMark(connector)
  if (Mark) return <Mark className={`${className} rounded-lg`} />
  return (
    <div
      className={`${className} rounded-lg border border-hood-line flex items-center justify-center font-mono text-hood-accent text-sm`}
    >
      {label.slice(0, 1)}
    </div>
  )
}
