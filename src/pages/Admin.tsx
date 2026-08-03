import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWalletClient } from 'wagmi'
import { isAddress, type Address } from 'viem'
import { ONDO_ASSETS, USDC } from '../config/ondo'
import { WETH } from '../lib/v3route'
import { V3_SWAP_ROUTER, V3_QUOTER, V3_FACTORY } from '../config/uniswapEth'
import { POOL_MANAGER, POSITION_MANAGER, STATE_VIEW, PERMIT2 } from '../config/launchV4'
import { launchpadAutoArtifact, getFactoryAddress, saveFactoryAddress, launchpadV2Artifact, launchpadV2Abi, getV2FactoryAddress, saveV2FactoryAddress } from '../config/launchpad'
import { isAdminWallet } from '../config/admin'
import { useDexPrices } from '../hooks/useDexPrices'
import { formatUsd, formatQty, shortAddr } from '../lib/format'

const EXPLORER = 'https://etherscan.io'

interface Row { label: string; address: Address }

const INFRA: { group: string; rows: Row[] }[] = [
  {
    group: 'Uniswap v3 (spot trading)',
    rows: [
      { label: 'SwapRouter02', address: V3_SWAP_ROUTER },
      { label: 'QuoterV2', address: V3_QUOTER },
      { label: 'V3 Factory', address: V3_FACTORY },
    ],
  },
  {
    group: 'Uniswap v4 (launch pools)',
    rows: [
      { label: 'PoolManager', address: POOL_MANAGER },
      { label: 'PositionManager', address: POSITION_MANAGER },
      { label: 'StateView', address: STATE_VIEW },
      { label: 'Permit2', address: PERMIT2 },
    ],
  },
  {
    group: 'Cash tokens',
    rows: [
      { label: 'USDC', address: USDC.address },
      { label: 'WETH', address: WETH },
    ],
  },
]

function useBytecodeStatus(addresses: Address[]) {
  const publicClient = usePublicClient()
  return useQuery({
    queryKey: ['bytecode-status', addresses],
    enabled: Boolean(publicClient),
    staleTime: 300_000,
    queryFn: async () => {
      const out: Record<string, boolean> = {}
      await Promise.all(
        addresses.map(async (a) => {
          try {
            const code = await publicClient!.getBytecode({ address: a })
            out[a.toLowerCase()] = Boolean(code && code.length > 2)
          } catch {
            out[a.toLowerCase()] = false
          }
        }),
      )
      return out
    },
  })
}

function AddrRow({ label, address, status, extra }: { label: string; address: Address; status?: boolean; extra?: React.ReactNode }) {
  return (
    <tr className="border-b border-hood-line/50 last:border-0">
      <td className="px-4 py-2.5 font-semibold">{label}</td>
      <td className="px-4 py-2.5">
        <a href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-hood-dim hover:text-hood-accent">
          {shortAddr(address)} ↗
        </a>
      </td>
      <td className="px-4 py-2.5 text-right">{extra}</td>
      <td className="px-4 py-2.5 text-right">
        {status === undefined ? <span className="terminal-chip">…</span>
          : status ? <span className="terminal-chip text-hood-accent">● live</span>
            : <span className="terminal-chip text-hood-red">✗ missing</span>}
      </td>
    </tr>
  )
}

function FactoryPanel({ status }: { status?: boolean }) {
  const { isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const [factory, setFactory] = useState<Address | undefined>(getFactoryAddress())
  const [deploying, setDeploying] = useState(false)
  const [error, setError] = useState<string>()

  async function deploy() {
    if (!walletClient || !publicClient) return
    setDeploying(true)
    setError(undefined)
    try {
      const hash = await walletClient.deployContract({
        abi: launchpadAutoArtifact.abi,
        bytecode: launchpadAutoArtifact.bytecode,
      })
      const rcpt = await publicClient.waitForTransactionReceipt({ hash })
      if (!rcpt.contractAddress) throw new Error('no contract address in receipt')
      saveFactoryAddress(rcpt.contractAddress)
      setFactory(rcpt.contractAddress)
    } catch (e) {
      setError((e as Error).message.split('\n')[0].slice(0, 200))
    } finally {
      setDeploying(false)
    }
  }

  return (
    <div className="panel overflow-hidden mb-5">
      <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">launchpad factory · auto-distribute rewards</div>
      <div className="px-4 py-4 space-y-3">
        {factory && (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="terminal-chip mb-1">active factory · new launches go here</div>
              <a href={`${EXPLORER}/address/${factory}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-hood-dim hover:text-hood-accent">{shortAddr(factory)} ↗</a>
            </div>
            {status === undefined ? <span className="terminal-chip">…</span>
              : status ? <span className="terminal-chip text-hood-accent">● live</span>
                : <span className="terminal-chip text-hood-red">✗ missing</span>}
          </div>
        )}
        <p className="text-hood-dim text-sm">
          Deploy the auto-distribute factory so new launches reward holders with one permissionless <b>Distribute</b> click —
          it pushes the paired asset to every holder, no per-holder claim (the caller keeps 1% for gas). It becomes the
          factory the Launch page uses; existing tokens keep working with their claim button.
        </p>
        <button className="btn-primary" onClick={deploy} disabled={!isConnected || deploying}>
          {deploying ? 'Deploying… confirm in wallet' : isConnected ? 'Deploy auto-distribute factory' : 'Connect a wallet to deploy'}
        </button>
        {error && <div className="font-mono text-xs text-hood-red break-all">✗ {error}</div>}
      </div>
    </div>
  )
}

const symbolAbi = [{ type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] }] as const

function V2LauncherPanel() {
  const { isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const [factory, setFactory] = useState<Address | undefined>(getV2FactoryAddress())
  const [deploying, setDeploying] = useState(false)
  const [newToken, setNewToken] = useState('')
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()

  const pairs = useQuery({
    queryKey: ['v2-pairs', factory],
    enabled: Boolean(publicClient && factory),
    refetchInterval: 20_000,
    queryFn: async () => {
      const list = (await publicClient!.readContract({ address: factory!, abi: launchpadV2Abi, functionName: 'allPairTokens' })) as Address[]
      const syms = await publicClient!.multicall({ contracts: list.map((a) => ({ address: a, abi: symbolAbi, functionName: 'symbol' as const })), allowFailure: true })
      return list.map((a, i) => ({ address: a, symbol: syms[i]?.status === 'success' ? String(syms[i].result) : '?' }))
    },
  })

  async function deploy() {
    if (!walletClient || !publicClient) return
    setDeploying(true); setError(undefined)
    try {
      const hash = await walletClient.deployContract({ abi: launchpadV2Artifact.abi, bytecode: launchpadV2Artifact.bytecode })
      const rcpt = await publicClient.waitForTransactionReceipt({ hash })
      if (!rcpt.contractAddress) throw new Error('no contract address in receipt')
      saveV2FactoryAddress(rcpt.contractAddress)
      setFactory(rcpt.contractAddress)
    } catch (e) {
      setError((e as Error).message.split('\n')[0].slice(0, 200))
    } finally { setDeploying(false) }
  }

  async function addPair() {
    if (!walletClient || !publicClient || !factory) return
    const t = newToken.trim()
    if (!isAddress(t)) { setError('enter a valid token address'); return }
    setBusy('add'); setError(undefined)
    try {
      const hash = await walletClient.writeContract({ address: factory, abi: launchpadV2Abi, functionName: 'addPairToken', args: [t as Address] })
      await publicClient.waitForTransactionReceipt({ hash })
      setNewToken(''); pairs.refetch()
    } catch (e) {
      setError((e as Error).message.split('\n')[0].slice(0, 160))
    } finally { setBusy(undefined) }
  }

  async function removePair(t: Address) {
    if (!walletClient || !publicClient || !factory) return
    setBusy(t.toLowerCase()); setError(undefined)
    try {
      const hash = await walletClient.writeContract({ address: factory, abi: launchpadV2Abi, functionName: 'removePairToken', args: [t] })
      await publicClient.waitForTransactionReceipt({ hash })
      pairs.refetch()
    } catch (e) {
      setError((e as Error).message.split('\n')[0].slice(0, 160))
    } finally { setBusy(undefined) }
  }

  return (
    <div className="panel overflow-hidden mb-5">
      <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">launcher v2 · pair against any approved asset</div>
      <div className="px-4 py-4 space-y-4">
        {!factory ? (
          <>
            <p className="text-hood-dim text-sm">
              Deploy the V2 launcher. New tokens can pair against any asset you approve here (WBTC, DOGE, SHIB, PEPE, stocks…).
              Same rewards + optional anti-snipe buys, plus a "launched on Unistreet.org" tag. WETH is approved by default.
            </p>
            <button className="btn-primary" onClick={deploy} disabled={!isConnected || deploying}>
              {deploying ? 'Deploying… confirm in wallet' : isConnected ? 'Deploy launcher v2' : 'Connect a wallet to deploy'}
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="terminal-chip mb-1">v2 factory</div>
                <a href={`${EXPLORER}/address/${factory}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-hood-dim hover:text-hood-accent">{shortAddr(factory)} ↗</a>
              </div>
              <span className="terminal-chip text-hood-accent">● deployed</span>
            </div>

            <div>
              <div className="terminal-chip mb-2">approved pairing assets</div>
              <div className="space-y-1.5">
                {pairs.isLoading ? (
                  <div className="terminal-chip">loading…</div>
                ) : (pairs.data ?? []).length === 0 ? (
                  <div className="terminal-chip">none yet</div>
                ) : (pairs.data ?? []).map((p) => (
                  <div key={p.address} className="flex items-center gap-2 rounded-lg border border-hood-line bg-hood-panel px-3 py-2">
                    <span className="font-bold text-sm">{p.symbol}</span>
                    <a href={`${EXPLORER}/address/${p.address}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-hood-dim hover:text-hood-accent">{shortAddr(p.address)} ↗</a>
                    <button className="ml-auto terminal-chip text-hood-red hover:text-hood-ink disabled:opacity-40" disabled={busy === p.address.toLowerCase()} onClick={() => removePair(p.address)}>
                      {busy === p.address.toLowerCase() ? 'removing…' : 'remove ✕'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="terminal-chip mb-2">add a pairing asset</div>
              <div className="flex gap-2">
                <input value={newToken} onChange={(e) => setNewToken(e.target.value)} placeholder="0x token address (WBTC / DOGE / SHIB / PEPE…)"
                  className="flex-1 bg-hood-panel border border-hood-line rounded-lg px-3 py-2 font-mono text-xs outline-none focus:border-hood-green" />
                <button className="btn-primary text-sm shrink-0" disabled={busy === 'add' || !newToken.trim()} onClick={addPair}>
                  {busy === 'add' ? 'adding…' : 'add'}
                </button>
              </div>
            </div>
          </>
        )}
        {error && <div className="font-mono text-xs text-hood-red break-all">✗ {error}</div>}
      </div>
    </div>
  )
}

export default function Admin() {
  const { address, isConnected } = useAccount()
  const prices = useDexPrices()
  const factoryAddr = getFactoryAddress()
  const infraAddrs = INFRA.flatMap((g) => g.rows.map((r) => r.address))
  const allAddrs = [...ONDO_ASSETS.map((a) => a.token), ...infraAddrs, ...(factoryAddr ? [factoryAddr] : [])]
  const status = useBytecodeStatus(allAddrs)
  const st = (a: Address) => status.data?.[a.toLowerCase()]

  let launches: { address: string; name?: string; symbol?: string; pair?: string }[] = []
  try {
    launches = JSON.parse(localStorage.getItem('unistreet:launches') || '[]')
  } catch { /* ignore */ }

  // Only the admin wallet may see or control this page.
  if (!isAdminWallet(address)) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="terminal-chip mb-2">▸ admin<span className="animate-blink">_</span></div>
        <div className="panel p-8 text-center">
          <div className="text-3xl mb-3">🔒</div>
          <h1 className="font-display text-2xl font-bold mb-2">Owner only</h1>
          <p className="text-hood-dim text-sm max-w-sm mx-auto">
            {isConnected
              ? 'This wallet does not control unistreet. Connect the owner wallet to manage the launchpad.'
              : 'Connect the owner wallet to access admin.'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="terminal-chip mb-2">▸ contracts<span className="animate-blink">_</span></div>
      <h1 className="font-display text-3xl font-bold tracking-tight mb-1">Contract oversight</h1>
      <p className="text-hood-dim text-sm mb-6">
        Every onchain contract unistreet touches, on Ethereum mainnet. Read-only — unistreet holds no keys and owns no
        protocol contracts. Live status is a bytecode check against the chain.
      </p>

      <FactoryPanel status={factoryAddr ? st(factoryAddr) : undefined} />

      <V2LauncherPanel />

      <div className="panel overflow-hidden mb-5">
        <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">stock tokens · Ondo Finance</div>
        <table className="w-full text-sm">
          <tbody>
            {ONDO_ASSETS.map((a) => {
              const d = prices.data?.[a.symbol]
              return (
                <AddrRow key={a.symbol} label={`${a.ticker} · ${a.symbol}`} address={a.token} status={st(a.token)}
                  extra={<span className="font-mono text-xs text-hood-dim">{formatUsd(d?.price)}{d?.liquidity ? ` · liq $${formatQty(d.liquidity, 0)}` : ''}</span>} />
              )
            })}
          </tbody>
        </table>
      </div>

      {INFRA.map((g) => (
        <div key={g.group} className="panel overflow-hidden mb-5">
          <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">{g.group}</div>
          <table className="w-full text-sm">
            <tbody>
              {g.rows.map((r) => <AddrRow key={r.label} label={r.label} address={r.address} status={st(r.address)} />)}
            </tbody>
          </table>
        </div>
      ))}

      <div className="panel overflow-hidden">
        <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">launched on unistreet · this browser</div>
        {launches.length === 0 ? (
          <div className="px-4 py-6 text-center terminal-chip">no launches recorded in this browser yet</div>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {launches.map((l) => (
                <AddrRow key={l.address} label={`${l.symbol ?? '?'} · ${l.name ?? ''}`} address={l.address as Address} status={st(l.address as Address)}
                  extra={<span className="terminal-chip">/{l.pair}</span>} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
