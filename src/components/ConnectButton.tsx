import { useState } from 'react'
import { useAccount, useDisconnect, useChainId, useSwitchChain } from 'wagmi'
import { mainnet } from '../config/chains'
import { shortAddr } from '../lib/format'
import WalletModal from './WalletModal'

export default function ConnectButton() {
  const { address, isConnected, connector } = useAccount()
  const { disconnect } = useDisconnect()
  const chainId = useChainId()
  const { switchChain } = useSwitchChain()
  const [menuOpen, setMenuOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)

  if (!isConnected) {
    return (
      <>
        <button className="btn-primary h-9 px-3 text-xs whitespace-nowrap sm:h-auto sm:px-5 sm:text-sm" onClick={() => setModalOpen(true)}>
          <span className="sm:hidden">Connect</span>
          <span className="hidden sm:inline">Connect Wallet</span>
        </button>
        <WalletModal open={modalOpen} onClose={() => setModalOpen(false)} />
      </>
    )
  }

  const onMainnet = chainId === mainnet.id

  return (
    <div className="relative">
      <button
        onClick={() => setMenuOpen((v) => !v)}
        className="flex h-9 max-w-[118px] items-center gap-1.5 whitespace-nowrap rounded-full border border-hood-line px-3 transition-colors hover:border-hood-green sm:h-auto sm:max-w-none sm:gap-2 sm:py-2 sm:pl-3 sm:pr-4"
        aria-label={`Wallet ${shortAddr(address!)}`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${onMainnet ? 'bg-hood-green animate-pulseGlow' : 'bg-hood-red'}`} />
        <span className="hidden font-mono text-xs text-hood-dim sm:inline">{onMainnet ? 'Ethereum' : 'Wrong Network'}</span>
        <span className="truncate font-mono text-xs sm:text-sm">{shortAddr(address!)}</span>
      </button>
      {menuOpen && (
        <div className="absolute right-0 mt-2 w-56 panel p-2 z-50 shadow-glow">
          {connector && (
            <div className="px-3 py-2 flex items-center gap-2 border-b border-hood-line mb-1">
              {connector.icon && <img src={connector.icon} alt="" className="w-4 h-4 rounded" />}
              <span className="terminal-chip">{connector.name}</span>
            </div>
          )}
          {!onMainnet && (
            <button
              className="w-full text-left px-3 py-2 rounded-lg hover:bg-hood-line/50 text-sm font-mono text-hood-accent"
              onClick={() => {
                switchChain({ chainId: mainnet.id })
                setMenuOpen(false)
              }}
            >
              ⛓ Switch to Ethereum
            </button>
          )}
          <button
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-hood-line/50 text-sm font-mono text-hood-red"
            onClick={() => {
              disconnect()
              setMenuOpen(false)
            }}
          >
            ⏻ Disconnect
          </button>
        </div>
      )}
    </div>
  )
}
