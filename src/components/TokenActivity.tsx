import { useEffect, useMemo, useRef, useState } from 'react'
import { formatUnits, type Address } from 'viem'
import { formatUsd, formatQty, shortAddr } from '../lib/format'
import type { TokenMarket, TraderStat, TxnRow } from '../hooks/useTokenMarket'

const EXPLORER = 'https://etherscan.io'
type Tab = 'txns' | 'holders' | 'traders'
const TRADERS_ENABLED = false

function ago(s: number) {
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}

function compact(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return `${Math.round(n)}`
}

function Funnel() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 5h18l-7 8v6l-4-2v-4z" />
    </svg>
  )
}

function pnlColor(v: number) {
  return v > 0 ? 'text-up' : v < 0 ? 'text-down' : 'text-hood-dim'
}

function tradeLabel(kind: string) {
  return kind === 'burn' ? '🔥 BURN' : kind.toUpperCase()
}

function openTransaction(tx: string) {
  const transactionWindow = window.open(`${EXPLORER}/tx/${tx}`, '_blank', 'noopener,noreferrer')
  if (transactionWindow) transactionWindow.opener = null
}

function TraderCard({ s, x, y, symbol, now }: { s: TraderStat; x: number; y: number; symbol: string; now: number }) {
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
  const cardWidth = 320
  const cardHeight = 238
  const left = x + cardWidth + 20 <= viewportWidth ? x + 12 : Math.max(12, x - cardWidth - 12)
  const top = Math.max(12, Math.min(y - 74, viewportHeight - cardHeight - 12))
  return (
    <div
      className="pointer-events-none fixed z-[90] w-80 overflow-hidden rounded-2xl border border-hood-green/30 bg-hood-panel/95 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_30px_rgba(181,47,43,0.10)] backdrop-blur-xl"
      style={{ left, top }}
    >
      <div className="flex items-center justify-between border-b border-hood-line/70 bg-gradient-to-r from-hood-green/10 via-transparent to-transparent px-4 py-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[8px] font-bold uppercase tracking-[0.2em] text-hood-faint">
            <span className="h-1.5 w-1.5 rounded-full bg-up shadow-[0_0_8px_rgba(66,189,126,0.7)]" /> Trader Snapshot
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-hood-ink">{shortAddr(s.address)}</div>
        </div>
        <div className="rounded-lg border border-hood-line bg-hood-card/70 px-2.5 py-1.5 text-right">
          <div className="font-mono text-[8px] uppercase tracking-wider text-hood-faint">TXNS</div>
          <div className="font-mono text-xs font-bold tnum text-hood-ink">{s.txns}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 p-3">
        <div className="rounded-xl border border-up/20 bg-up/5 p-3">
          <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-wider text-up"><span>BUYS</span><span>{s.buys}</span></div>
          <div className="mt-2 font-mono text-sm font-bold tnum text-hood-ink">{s.buys ? formatUsd(s.boughtUsd) : '—'}</div>
          <div className="mt-0.5 truncate font-mono text-[9px] tnum text-hood-dim">{formatQty(s.boughtToken, 0)} {symbol}</div>
        </div>
        <div className="rounded-xl border border-down/20 bg-down/5 p-3">
          <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-wider text-down"><span>SELLS</span><span>{s.sells}</span></div>
          <div className="mt-2 font-mono text-sm font-bold tnum text-hood-ink">{s.sells ? formatUsd(s.soldUsd) : '—'}</div>
          <div className="mt-0.5 truncate font-mono text-[9px] tnum text-hood-dim">{formatQty(s.soldToken, 0)} {symbol}</div>
        </div>
        <div className="rounded-xl border border-hood-line bg-hood-card/50 p-3">
          <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-hood-faint">REALIZED PNL</div>
          <div className={`mt-1 font-mono text-sm font-bold tnum ${pnlColor(s.realizedPnl)}`}>{formatUsd(s.realizedPnl)}</div>
        </div>
        <div className="rounded-xl border border-hood-line bg-hood-card/50 p-3">
          <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-hood-faint">UNREALIZED</div>
          <div className={`mt-1 font-mono text-sm font-bold tnum ${s.balanceToken > 0 ? pnlColor(s.unrealizedPnl) : 'text-hood-dim'}`}>{s.balanceToken > 0 ? formatUsd(s.unrealizedPnl) : '—'}</div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-hood-line/70 px-4 py-2.5 font-mono text-[8px] uppercase tracking-[0.14em] text-hood-faint">
        <span>ACTIVE {ago(Math.max(0, Math.round((now - s.lastTs) / 1000)))} AGO</span>
        <span className="text-hood-dim">BAL {formatQty(s.balanceToken, 2)} {symbol}</span>
      </div>
    </div>
  )
}

export function TokenActivity({
  data,
  isLoading,
  isError,
  now,
  symbol,
  txnRows,
  hasMore,
  loadMore,
  loadingMore,
  txnsLoading,
}: {
  data?: TokenMarket
  isLoading: boolean
  isError: boolean
  now: number
  symbol: string
  txnRows: TxnRow[]
  hasMore: boolean
  loadMore: () => void
  loadingMore: boolean
  txnsLoading: boolean
}) {
  const [tab, setTab] = useState<Tab>('txns')
  const [filter, setFilter] = useState<Address>()
  const [hover, setHover] = useState<{ s: TraderStat; x: number; y: number }>()
  const [visible, setVisible] = useState(60)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Every trader shown in the table gets a hover card. Prefer the full stats from useTokenMarket (they
  // include on-chain balance + unrealized PnL) but that set is capped/windowed — so for any trader it
  // misses (the long tail, or rows from older paginated pages) synthesize stats from the loaded txns:
  // buys/sells/volume + realized PnL (soldUsd − boughtUsd). Balance-dependent fields stay 0 (shown as —).
  const traderOf = useMemo(() => {
    const m = new Map<string, TraderStat>()
    const full = new Set<string>()
    for (const s of data?.traders ?? []) {
      const k = s.address.toLowerCase()
      m.set(k, s)
      full.add(k)
    }
    for (const t of txnRows) {
      if (t.kind === 'burn' || !t.trader) continue
      const k = t.trader.toLowerCase()
      if (full.has(k)) continue // already have complete stats (incl. balance) from useTokenMarket
      let s = m.get(k)
      if (!s) {
        s = { address: t.trader, buys: 0, sells: 0, txns: 0, boughtToken: 0, soldToken: 0, boughtUsd: 0, soldUsd: 0, balanceToken: 0, balanceUsd: 0, realizedPnl: 0, unrealizedPnl: 0, lastTs: 0 }
        m.set(k, s)
      }
      s.txns++
      if (t.kind === 'buy') { s.buys++; s.boughtToken += t.tokenAmt; s.boughtUsd += t.usd ?? 0 }
      else { s.sells++; s.soldToken += t.tokenAmt; s.soldUsd += t.usd ?? 0 }
      if (t.ts > s.lastTs) s.lastTs = t.ts
      s.realizedPnl = s.soldUsd - s.boughtUsd
    }
    return m
  }, [data?.traders, txnRows])

  const filtered = useMemo(() => {
    const f = filter?.toLowerCase()
    return f ? txnRows.filter((t) => t.trader?.toLowerCase() === f) : txnRows
  }, [txnRows, filter])
  const txns = useMemo(() => filtered.slice(0, visible), [filtered, visible])

  // Reset the reveal window whenever the trader filter changes.
  useEffect(() => { setVisible(60) }, [filter])

  // Infinite scroll: reveal more already-loaded rows first, and once those run out fetch the next
  // older block-window from chain — so the table fills in as the user scrolls toward the bottom.
  useEffect(() => {
    if (tab !== 'txns') return
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        if (visible < filtered.length) setVisible((v) => v + 60)
        else if (hasMore && !loadingMore) loadMore()
      },
      { root: scrollRef.current, rootMargin: '600px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [tab, visible, filtered.length, hasMore, loadingMore, loadMore])

  const filterTrader = (addr: Address) => { setFilter(addr); setTab('txns') }
  const txnsSyncing = txnsLoading && txnRows.length === 0

  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button
      key={t}
      onClick={() => setTab(t)}
      className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2 font-mono text-[10px] font-bold uppercase tracking-wide transition-all sm:text-xs ${tab === t ? 'bg-hood-green/10 text-hood-accent ring-1 ring-hood-green/30' : 'text-hood-dim hover:bg-hood-card hover:text-hood-ink'}`}
    >
      <span>{label}</span>{count !== undefined && <span className="text-[9px] opacity-60">{count}</span>}
    </button>
  )

  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-hood-line bg-hood-panel p-2 sm:flex sm:items-center sm:gap-2">
        <div className="grid grid-cols-2 gap-1 sm:flex sm:items-center">
          {tabBtn('txns', 'TXNS')}
          {tabBtn('holders', 'HOLDERS', data?.holderCount)}
          {TRADERS_ENABLED && tabBtn('traders', 'TRADERS', data?.traders.length)}
        </div>
        {filter && (
          <button onClick={() => setFilter(undefined)} className="mt-2 w-full rounded-lg border border-hood-green/30 bg-hood-green/5 px-2 py-2 text-center font-mono text-[9px] uppercase tracking-wider text-hood-accent hover:text-hood-ink sm:ml-auto sm:mt-0 sm:w-auto">
            TRADER {shortAddr(filter)} ✕
          </button>
        )}
      </div>

      {isError && !data && txnRows.length === 0 ? (
        <div className="px-4 py-8 text-center terminal-chip">could not sync</div>
      ) : (
        <div onMouseLeave={() => setHover(undefined)}>
          {tab === 'txns' && (
            <div ref={scrollRef} className="max-h-[70vh] overflow-auto">
            <div className="divide-y divide-hood-line/50 sm:hidden">
              {txns.length === 0 ? (
                <div className="px-4 py-8 text-center terminal-chip">{txnsSyncing ? 'SYNCING ONCHAIN…' : filter ? 'NO TXNS FOR THIS TRADER' : 'NO TRADES YET'}</div>
              ) : txns.map((t) => (
                <a
                  key={`mobile-${t.tx}-${t.logIndex}`}
                  href={`${EXPLORER}/tx/${t.tx}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block px-4 py-3.5 transition-colors hover:bg-hood-green/5 active:bg-hood-green/10"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[9px] font-bold ${t.kind === 'buy' ? 'border-up/30 bg-up/10 text-up' : t.kind === 'sell' ? 'border-down/30 bg-down/10 text-down' : 'border-amber-400/30 bg-amber-400/10 text-amber-400'}`}>
                      {tradeLabel(t.kind)}
                    </span>
                    <div className="flex min-w-0 items-baseline gap-2 text-right">
                      <span className="truncate font-mono text-sm font-bold tnum text-hood-ink">{t.usd !== undefined ? formatUsd(t.usd) : '—'}</span>
                      <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-hood-faint">{ago(Math.max(0, Math.round((now - t.ts) / 1000)))}</span>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-4">
                    <div className="min-w-0">
                      <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-hood-faint">{symbol} AMOUNT</div>
                      <div className="mt-1 truncate font-mono text-xs font-bold tnum text-hood-ink">{formatQty(t.tokenAmt, 2)}</div>
                    </div>
                    <div className="min-w-0 text-right">
                      <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-hood-faint">PRICE</div>
                      <div className="mt-1 truncate font-mono text-xs tnum text-hood-dim">{t.priceUsd !== undefined ? formatUsd(t.priceUsd) : '—'}</div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-hood-line/40 pt-2">
                    <span className="truncate font-mono text-[9px] uppercase tracking-wider text-hood-dim">{t.trader ? shortAddr(t.trader) : 'PROTOCOL'}</span>
                    <span className="shrink-0 font-mono text-[8px] uppercase tracking-[0.16em] text-hood-faint">VIEW TXN</span>
                  </div>
                </a>
              ))}
            </div>
            <table className="hidden w-full min-w-[640px] text-sm sm:table">
              <thead className="sticky top-0 z-20 bg-hood-panel">
                <tr className="border-b border-hood-line">
                  {['type', symbol, 'value', 'price', 'trader', 'time'].map((h, i) => (
                    <th key={i} className={`terminal-chip font-normal px-3 py-2 ${i === 0 || i === 4 ? 'text-left' : 'text-right'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {txns.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center terminal-chip">{txnsSyncing ? 'syncing onchain…' : filter ? 'no txns for this trader' : 'no trades yet'}</td></tr>
                ) : txns.map((t) => {
                  const s = t.trader ? traderOf.get(t.trader.toLowerCase()) : undefined
                  return (
                    <tr
                      key={t.tx + t.logIndex}
                      role="link"
                      tabIndex={0}
                      aria-label={`View ${t.kind} transaction on Etherscan`}
                      onClick={() => openTransaction(t.tx)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          openTransaction(t.tx)
                        }
                      }}
                      className="group cursor-pointer border-b border-hood-line/40 last:border-0 transition-all hover:bg-gradient-to-r hover:from-hood-green/10 hover:to-transparent hover:shadow-[inset_3px_0_0_rgba(201,59,52,0.75)] focus-visible:bg-hood-green/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-hood-green/40"
                    >
                      <td className="px-3 py-2">
                        <span className={`font-mono text-xs font-bold ${t.kind === 'buy' ? 'text-up' : t.kind === 'sell' ? 'text-down' : 'text-amber-400'}`}>
                          {tradeLabel(t.kind)}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono tnum text-right">{formatQty(t.tokenAmt, 2)}</td>
                      <td className="px-3 py-2 font-mono tnum text-right">{t.usd !== undefined ? formatUsd(t.usd) : '—'}</td>
                      <td className="px-3 py-2 font-mono tnum text-right text-hood-dim">{t.priceUsd !== undefined ? formatUsd(t.priceUsd) : '—'}</td>
                      <td className="px-3 py-2" onMouseEnter={(e) => s && setHover({ s, x: e.currentTarget.getBoundingClientRect().right, y: e.currentTarget.getBoundingClientRect().top })} onMouseLeave={() => setHover(undefined)}>
                        {t.trader ? (
                          <div className="flex items-center gap-2">
                            <a onClick={(event) => event.stopPropagation()} href={`${EXPLORER}/address/${t.trader}`} target="_blank" rel="noreferrer" className="rounded-md border border-transparent px-1.5 py-1 font-mono text-xs transition-all group-hover:border-hood-green/25 group-hover:bg-hood-green/10 group-hover:text-hood-accent">{shortAddr(t.trader)}</a>
                            <button onClick={(event) => { event.stopPropagation(); filterTrader(t.trader!) }} title="filter this trader's txns" className="text-hood-faint hover:text-hood-accent transition-colors"><Funnel /></button>
                          </div>
                        ) : <span className="inline-flex rounded-md border border-transparent px-1.5 py-1 font-mono text-xs uppercase tracking-wider text-hood-faint">PROTOCOL</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span className="terminal-chip tnum">{ago(Math.max(0, Math.round((now - t.ts) / 1000)))}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {(loadingMore || hasMore || visible < filtered.length) && (
              <div ref={sentinelRef} className="border-t border-hood-line/40 px-4 py-4 text-center terminal-chip">
                {loadingMore
                  ? 'loading more history…'
                  : hasMore || visible < filtered.length
                    ? `scroll for more · ${filtered.length}${hasMore ? '+' : ''} txns`
                    : ''}
              </div>
            )}
            </div>
          )}

          {tab === 'holders' && (
            <div className="max-h-[70vh] overflow-auto">
            <div className="divide-y divide-hood-line/50 sm:hidden">
              {(data?.holders ?? []).length === 0 ? (
                <div className="px-4 py-8 text-center terminal-chip">{isLoading && !data ? 'SYNCING ONCHAIN…' : 'NO HOLDERS YET'}</div>
              ) : (data?.holders ?? []).map((h, i) => (
                <div key={`mobile-${h.address}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-hood-line bg-hood-panel font-mono text-[10px] text-hood-dim">{i + 1}</span>
                  <div className="min-w-0">
                    <a href={`${EXPLORER}/address/${h.address}`} target="_blank" rel="noreferrer" className="font-mono text-xs hover:text-hood-accent">{shortAddr(h.address)}</a>
                    <div className="mt-1 font-mono text-[9px] uppercase tracking-wider text-hood-faint">{formatQty(Number(formatUnits(h.balance, 18)), 0)} {symbol}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xs font-bold tnum">{h.pct.toFixed(2)}%</div>
                    <div className="font-mono text-[9px] text-hood-faint tnum">{h.usd !== undefined ? formatUsd(h.usd) : '—'}</div>
                    <button onClick={() => filterTrader(h.address)} className="mt-1 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-hood-accent"><Funnel /> TXNS</button>
                  </div>
                </div>
              ))}
            </div>
            <table className="hidden w-full min-w-[560px] text-sm sm:table">
              <thead className="sticky top-0 z-20 bg-hood-panel">
                <tr className="border-b border-hood-line">
                  {['#', 'address', '%', symbol, 'value', ''].map((h, i) => (
                    <th key={i} className={`terminal-chip font-normal px-3 py-2 ${i <= 1 ? 'text-left' : 'text-right'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data?.holders ?? []).length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center terminal-chip">{isLoading && !data ? 'syncing onchain…' : 'no holders yet'}</td></tr>
                ) : (data?.holders ?? []).map((h, i) => (
                  <tr key={h.address} className="border-b border-hood-line/40 last:border-0 transition-colors hover:bg-hood-green/5">
                    <td className="px-3 py-2 terminal-chip w-8">{i + 1}</td>
                    <td className="px-3 py-2"><a href={`${EXPLORER}/address/${h.address}`} target="_blank" rel="noreferrer" className="font-mono text-xs hover:text-hood-accent">{shortAddr(h.address)}</a></td>
                    <td className="px-3 py-2 font-mono text-xs tnum text-right text-hood-dim">{h.pct.toFixed(2)}%</td>
                    <td className="px-3 py-2 font-mono text-xs tnum text-right">{formatQty(Number(formatUnits(h.balance, 18)), 0)}</td>
                    <td className="px-3 py-2 font-mono text-xs tnum text-right">{h.usd !== undefined ? formatUsd(h.usd) : '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => filterTrader(h.address)} className="terminal-chip hover:text-hood-accent inline-flex items-center gap-1"><Funnel /> txns</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}

          {TRADERS_ENABLED && tab === 'traders' && (
            <>
            <div className="divide-y divide-hood-line/50 sm:hidden">
              {(data?.traders ?? []).length === 0 ? (
                <div className="px-4 py-8 text-center terminal-chip">NO TRADERS YET</div>
              ) : (data?.traders ?? []).map((s, i) => (
                <button key={`mobile-${s.address}`} onClick={() => filterTrader(s.address)} className="block w-full px-3 py-3 text-left transition-colors hover:bg-hood-green/5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hood-line bg-hood-panel font-mono text-[10px] text-hood-dim">{i + 1}</span>
                      <span className="truncate font-mono text-xs">{shortAddr(s.address)}</span>
                    </div>
                    <div className="text-right">
                      <div className="terminal-chip">REALIZED PNL</div>
                      <div className={`font-mono text-xs font-bold ${pnlColor(s.realizedPnl)}`}>{formatUsd(s.realizedPnl)}</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-hood-line bg-hood-panel/50 p-2.5">
                    <div>
                      <div className="font-mono text-[8px] uppercase tracking-wider text-up">BUYS · {s.buys}</div>
                      <div className="mt-1 font-mono text-[10px] font-bold tnum">{s.buys ? formatUsd(s.boughtUsd) : '—'}</div>
                    </div>
                    <div>
                      <div className="font-mono text-[8px] uppercase tracking-wider text-down">SELLS · {s.sells}</div>
                      <div className="mt-1 font-mono text-[10px] font-bold tnum">{s.sells ? formatUsd(s.soldUsd) : '—'}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-[8px] uppercase tracking-wider text-hood-faint">BALANCE</div>
                      <div className="mt-1 font-mono text-[10px] font-bold tnum">{s.balanceToken > 0 ? formatUsd(s.balanceUsd) : '—'}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
            <table className="hidden w-full min-w-[800px] text-sm sm:table">
              <thead>
                <tr className="border-b border-hood-line">
                  {['#', 'TRADER', 'BUYS', 'SELLS', 'PNL', 'UNREALIZED', 'BALANCE', 'TXNS'].map((h, i) => (
                    <th key={i} className={`terminal-chip font-normal px-3 py-2 ${i <= 1 ? 'text-left' : 'text-right'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data?.traders ?? []).length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center terminal-chip">no traders yet</td></tr>
                ) : (data?.traders ?? []).map((s, i) => (
                  <tr
                    key={s.address}
                    onClick={() => filterTrader(s.address)}
                    className="border-b border-hood-line/40 last:border-0 cursor-pointer transition-colors hover:bg-hood-green/5"
                  >
                    <td className="px-3 py-2 terminal-chip w-8">{i + 1}</td>
                    <td className="px-3 py-2" onMouseMove={(e) => setHover({ s, x: e.clientX, y: e.clientY })} onMouseLeave={() => setHover(undefined)}>
                      <span className="font-mono text-xs">{shortAddr(s.address)}</span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {s.buys ? (<><div className="font-mono text-xs tnum text-up">{formatUsd(s.boughtUsd)}</div><div className="terminal-chip tnum">{compact(s.boughtToken)} · {s.buys}</div></>) : <span className="text-hood-faint">—</span>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {s.sells ? (<><div className="font-mono text-xs tnum text-down">{formatUsd(s.soldUsd)}</div><div className="terminal-chip tnum">{compact(s.soldToken)} · {s.sells}</div></>) : <span className="text-hood-faint">—</span>}
                    </td>
                    <td className={`px-3 py-2 font-mono text-xs tnum text-right font-bold ${pnlColor(s.realizedPnl)}`}>{formatUsd(s.realizedPnl)}</td>
                    <td className={`px-3 py-2 font-mono text-xs tnum text-right ${s.balanceToken > 0 ? pnlColor(s.unrealizedPnl) : 'text-hood-faint'}`}>{s.balanceToken > 0 ? formatUsd(s.unrealizedPnl) : '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs tnum text-right">{s.balanceToken > 0 ? formatUsd(s.balanceUsd) : '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs tnum text-right text-hood-dim">{s.txns}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </>
          )}
        </div>
      )}

      {hover && <TraderCard s={hover.s} x={hover.x} y={hover.y} symbol={symbol} now={now} />}
    </div>
  )
}
