import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatUnits, type Address } from 'viem'
import { useAccount, useBalance, usePublicClient, useReadContracts, useWalletClient } from 'wagmi'
import { erc20Abi } from '../abi/erc20'
import { ONDO_ASSETS, PAIR_ASSETS, USDC } from '../config/ondo'
import { getFactoryAddress, launchpadFactoryAbi } from '../config/launchpad'
import { EthMark } from '../components/EthMark'
import { useDexPrices } from '../hooks/useDexPrices'
import { useEthPrice } from '../hooks/useEthPrice'
import { useLaunches } from '../hooks/useLaunches'
import { useLaunchPrices } from '../hooks/useLaunchPrices'
import { useV2Pairs } from '../hooks/useV2Pairs'
import { useTokenMarkets } from '../hooks/useTokenMarkets'
import { formatUsd, formatQty } from '../lib/format'

const USDT: Address = '0xdAC17F958D2ee523a2206206994597C13D831ec7'

// Curated assets (ETH/USDC/Ondo) already tracked above; anything else in the V2 pairing registry
// (WBTC/DOGE/SHIB/PEPE…) a wallet holds is tracked as a plain token holding.
const CURATED = new Set(PAIR_ASSETS.map((p) => p.token.toLowerCase()))

const pairByToken: Record<string, { ticker: string; decimals: number }> = Object.fromEntries(
  PAIR_ASSETS.map((p) => [p.token.toLowerCase(), { ticker: p.ticker, decimals: p.decimals }]),
)

const rewardsAbi = [
  { type: 'function', name: 'withdrawableRewardOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'holdersShare', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'launcher', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'claimReward', stateMutability: 'nonpayable', inputs: [], outputs: [{ type: 'uint256' }] },
] as const

function LaunchRewards({ address }: { address: Address }) {
  const factory = getFactoryAddress()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const launches = useLaunches()
  const list = launches.data ?? []
  const [busy, setBusy] = useState<string>()

  const info = useReadContracts({
    contracts: list.flatMap((l) => [
      { address: l.address, abi: rewardsAbi, functionName: 'withdrawableRewardOf' as const, args: [address] as const },
      { address: l.address, abi: rewardsAbi, functionName: 'holdersShare' as const },
      { address: l.address, abi: rewardsAbi, functionName: 'launcher' as const },
    ]),
    query: { enabled: list.length > 0, refetchInterval: 30_000 },
  })

  const rows = list
    .map((l, i) => ({
      l,
      claimable: (info.data?.[i * 3]?.result as bigint | undefined) ?? 0n,
      holders: (info.data?.[i * 3 + 1]?.result as boolean | undefined) ?? false,
      isLauncher: ((info.data?.[i * 3 + 2]?.result as Address | undefined) ?? '').toLowerCase() === address.toLowerCase(),
      paired: pairByToken[l.pairedStock.toLowerCase()] ?? { ticker: '?', decimals: 18 },
    }))
    .filter((r) => r.claimable > 0n || r.isLauncher)

  if (!factory || !rows.length) return null

  async function run(id: string, fn: () => Promise<`0x${string}`>) {
    if (!publicClient) return
    setBusy(id)
    try {
      const hash = await fn()
      await publicClient.waitForTransactionReceipt({ hash })
      info.refetch()
    } catch { /* surfaced by wallet */ } finally {
      setBusy(undefined)
    }
  }

  return (
    <div className="panel overflow-hidden mt-5">
      <div className="terminal-chip px-4 py-3 border-b border-hood-line bg-hood-panel">launchpad rewards · 1% trading fees (paired asset)</div>
      <table className="w-full text-sm">
        <tbody>
          {rows.map((r) => (
            <tr key={r.l.address} className="border-b border-hood-line/50 last:border-0">
              <td className="px-4 py-3">
                <div className="font-bold">{r.l.symbol || '—'}</div>
                <div className="terminal-chip">{r.holders ? 'holders share' : 'dev-only'}{r.isLauncher ? ' · you launched' : ''}</div>
              </td>
              <td className="px-4 py-3 font-mono tnum text-right">
                {r.holders ? `${formatQty(Number(formatUnits(r.claimable, r.paired.decimals)), 6)} ${r.paired.ticker}` : '—'}
                <div className="terminal-chip">{r.holders ? 'your claimable' : 'fees → dev on collect'}</div>
              </td>
              <td className="px-4 py-3">
                <div className={r.holders ? 'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2' : ''}>
                <button className="group min-h-12 rounded-2xl border border-hood-line bg-hood-panel px-3 py-2 text-left transition-all hover:border-hood-green hover:bg-hood-green/5 disabled:pointer-events-none disabled:opacity-40" disabled={busy === `c-${r.l.address}` || !walletClient}
                  onClick={() => run(`c-${r.l.address}`, () => walletClient!.writeContract({ address: factory, abi: launchpadFactoryAbi, functionName: 'claimFees', args: [r.l.address] }))}>
                  <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-hood-dim">Step 1</span>
                  <span className="block text-xs font-bold text-hood-ink group-hover:text-hood-accent">{busy === `c-${r.l.address}` ? 'Collecting…' : 'Collect fees'}</span>
                </button>
                {r.holders && (
                  <>
                    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-hood-green/40 bg-hood-green/10 font-mono text-sm text-hood-accent" aria-hidden>→</div>
                    <button className="min-h-12 rounded-2xl bg-gradient-to-br from-hood-green to-hood-greenDeep px-3 py-2 text-left text-hood-cream shadow-glowSm transition-all hover:from-hood-greenBright hover:to-hood-green disabled:pointer-events-none disabled:opacity-35" disabled={busy === `r-${r.l.address}` || r.claimable === 0n || !walletClient}
                      onClick={() => run(`r-${r.l.address}`, () => walletClient!.writeContract({ address: r.l.address, abi: rewardsAbi, functionName: 'claimReward' }))}>
                      <span className="block font-mono text-[9px] uppercase tracking-[0.18em] opacity-70">Step 2</span>
                      <span className="block text-xs font-bold">{busy === `r-${r.l.address}` ? 'Claiming…' : 'Claim'}</span>
                    </button>
                  </>
                )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type Kind = 'cash' | 'stock' | 'launched' | 'token'
interface Holding {
  key: string
  symbol: string
  name: string
  qty: number
  price?: number
  value?: number
  kind: Kind
  logoURI?: string
  href?: string
}

function Badge({ h }: { h: Holding }) {
  if (h.symbol === 'ETH') return <EthMark size={32} className="rounded-full" />
  if (h.logoURI) return <img src={h.logoURI} alt="" className="w-8 h-8 rounded-full bg-hood-card object-cover" />
  const ch = h.kind === 'cash' ? '$' : h.symbol.slice(0, 2)
  return <span className="w-8 h-8 rounded-full bg-hood-green/15 border border-hood-green/40 flex items-center justify-center text-xs font-bold text-hood-accent">{ch}</span>
}

export default function Portfolio() {
  const navigate = useNavigate()
  const { address, isConnected } = useAccount()
  const prices = useDexPrices()
  const ethPrice = useEthPrice().data
  const eth = useBalance({ address })
  const launches = useLaunches()
  const launchList = launches.data ?? []
  const launchPrices = useLaunchPrices(launchList)

  const cash = useReadContracts({
    contracts: address
      ? [
          { address: USDC.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
          { address: USDT, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
        ]
      : [],
    query: { enabled: Boolean(address), refetchInterval: 20_000 },
  })
  const stocks = useReadContracts({
    contracts: address ? ONDO_ASSETS.map((a) => ({ address: a.token, abi: erc20Abi, functionName: 'balanceOf' as const, args: [address] as const })) : [],
    query: { enabled: Boolean(address), refetchInterval: 20_000 },
  })
  const launched = useReadContracts({
    contracts: address && launchList.length ? launchList.map((l) => ({ address: l.address, abi: erc20Abi, functionName: 'balanceOf' as const, args: [address] as const })) : [],
    query: { enabled: Boolean(address && launchList.length), refetchInterval: 30_000 },
  })

  // V2 registry pairing assets the wallet may hold (WBTC/DOGE/SHIB/PEPE/SPX…), priced by address.
  const pairsQ = useV2Pairs()
  const extraPairs = useMemo(() => (pairsQ.data ?? []).filter((p) => !CURATED.has(p.token.toLowerCase())), [pairsQ.data])
  const extraAddrs = useMemo(() => extraPairs.map((p) => p.token), [extraPairs])
  const extraMarkets = useTokenMarkets(extraAddrs)
  const extraBals = useReadContracts({
    contracts: address && extraAddrs.length ? extraAddrs.map((a) => ({ address: a, abi: erc20Abi, functionName: 'balanceOf' as const, args: [address] as const })) : [],
    query: { enabled: Boolean(address && extraAddrs.length), refetchInterval: 30_000 },
  })

  const holdings = useMemo(() => {
    const list: Holding[] = []
    const ethQty = eth.data ? Number(formatUnits(eth.data.value, 18)) : 0
    if (ethQty > 0) list.push({ key: 'ETH', symbol: 'ETH', name: 'Ethereum', qty: ethQty, price: ethPrice, value: ethPrice ? ethQty * ethPrice : undefined, kind: 'cash' })
    const usdc = Number(formatUnits((cash.data?.[0]?.result as bigint | undefined) ?? 0n, 6))
    const usdt = Number(formatUnits((cash.data?.[1]?.result as bigint | undefined) ?? 0n, 6))
    if (usdc > 0) list.push({ key: 'USDC', symbol: 'USDC', name: 'USD Coin', qty: usdc, price: 1, value: usdc, kind: 'cash' })
    if (usdt > 0) list.push({ key: 'USDT', symbol: 'USDT', name: 'Tether', qty: usdt, price: 1, value: usdt, kind: 'cash' })

    ONDO_ASSETS.forEach((a, i) => {
      const bal = (stocks.data?.[i]?.result as bigint | undefined) ?? 0n
      const qty = Number(formatUnits(bal, a.decimals))
      if (qty <= 0) return
      const price = prices.data?.[a.symbol]?.price
      list.push({ key: a.symbol, symbol: a.ticker, name: a.name, qty, price, value: price !== undefined ? qty * price : undefined, kind: 'stock', logoURI: a.logoURI, href: `/trade/${a.symbol}` })
    })

    launchList.forEach((l, i) => {
      const bal = (launched.data?.[i]?.result as bigint | undefined) ?? 0n
      const qty = Number(formatUnits(bal, 18))
      if (qty <= 0) return
      const price = launchPrices[l.address.toLowerCase()]?.priceUsd
      list.push({ key: l.address, symbol: l.symbol || '—', name: l.name || 'Launched token', qty, price, value: price !== undefined ? qty * price : undefined, kind: 'launched', logoURI: l.image || undefined, href: `/token/${l.address}` })
    })

    extraPairs.forEach((p, i) => {
      const bal = (extraBals.data?.[i]?.result as bigint | undefined) ?? 0n
      const qty = Number(formatUnits(bal, p.decimals))
      if (qty <= 0) return
      const m = extraMarkets.data?.[p.token.toLowerCase()]
      const price = m?.price
      list.push({ key: p.token, symbol: p.ticker, name: p.name || p.ticker, qty, price, value: price !== undefined ? qty * price : undefined, kind: 'token', logoURI: m?.imageUrl })
    })

    list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    const total = list.reduce((s, h) => s + (h.value ?? 0), 0)
    const cashV = list.filter((h) => h.kind === 'cash').reduce((s, h) => s + (h.value ?? 0), 0)
    return { list, total, cashV, stockV: total - cashV }
  }, [eth.data, ethPrice, cash.data, stocks.data, launched.data, prices.data, launchList, launchPrices, extraPairs, extraBals.data, extraMarkets.data])

  if (!isConnected) {
    return (
      <div className="max-w-xl mx-auto">
        <div className="terminal-chip mb-2">▸ portfolio<span className="animate-blink">_</span></div>
        <div className="panel p-8 text-center">
          <div className="text-3xl mb-3">▦</div>
          <h1 className="font-display text-2xl font-bold mb-2">Your holdings, valued live</h1>
          <p className="text-hood-dim text-sm max-w-sm mx-auto">Connect a wallet to see everything you hold — ETH, USDC, USDT, tokenized stocks, and tokens you've launched.</p>
        </div>
      </div>
    )
  }

  const kindLabel: Record<Kind, string> = { cash: 'cash', stock: 'stock', launched: 'launched', token: 'token' }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="terminal-chip mb-2">▸ portfolio<span className="animate-blink">_</span></div>

      <div className="panel p-6 mb-5 shadow-glow">
        <div className="terminal-chip mb-1">total value</div>
        <div className="text-4xl font-extrabold font-mono tracking-tight">{formatUsd(holdings.total)}</div>
        <div className="terminal-chip mt-2">{formatUsd(holdings.stockV)} in stocks · {formatUsd(holdings.cashV)} cash</div>
      </div>

      {holdings.list.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="text-hood-dim text-sm mb-4">Nothing in this wallet yet.</p>
          <Link to="/home" className="btn-primary inline-block">Browse markets →</Link>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-hood-line">
                {['asset', 'balance', 'price', 'value'].map((h) => (
                  <th key={h} className="terminal-chip font-normal px-4 py-3 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {holdings.list.map((h) => (
                <tr
                  key={h.key}
                  role={h.href ? 'link' : undefined}
                  tabIndex={h.href ? 0 : undefined}
                  aria-label={h.href ? `View ${h.symbol}` : undefined}
                  onClick={h.href ? () => navigate(h.href!) : undefined}
                  onKeyDown={h.href ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      navigate(h.href!)
                    }
                  } : undefined}
                  className={`border-b border-hood-line/50 last:border-0 transition-colors hover:bg-hood-line/20 focus-visible:bg-hood-line/30 focus-visible:outline-none ${h.href ? 'cursor-pointer' : ''}`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Badge h={h} />
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-1.5">{h.symbol}<span className="terminal-chip border border-hood-line rounded px-1 py-0.5">{kindLabel[h.kind]}</span></div>
                        <div className="terminal-chip truncate">{h.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono tnum">{formatQty(h.qty, 4)}</td>
                  <td className="px-4 py-3 font-mono tnum">{h.price !== undefined ? formatUsd(h.price) : '—'}</td>
                  <td className="px-4 py-3 font-mono tnum font-bold">{h.value !== undefined ? formatUsd(h.value) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {address && <LaunchRewards address={address} />}
    </div>
  )
}
