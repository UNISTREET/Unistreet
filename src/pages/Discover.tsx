import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ONDO_ASSETS, PAIR_ASSETS, type OndoAsset } from '../config/ondo'
import { useDexPrices, type DexData } from '../hooks/useDexPrices'
import { useV2Pairs } from '../hooks/useV2Pairs'
import { useTokenMarkets } from '../hooks/useTokenMarkets'
import { useLaunches } from '../hooks/useLaunches'
import { useLaunchPrices } from '../hooks/useLaunchPrices'
import { formatUsd, formatQty } from '../lib/format'

type Filter = 'all' | 'stock' | 'etf' | 'token'
type Sort = 'name' | 'price' | 'change' | 'volume'
type LaunchSort = 'trending' | 'new' | 'mcap'
const LAUNCH_PAGE_SIZE = 9

const TOKEN_LOGOS: Record<string, string> = {
  SHIB: '/shib.png',
  SPCXON: '/spcxon.png',
}

function TokenLogo({ a, size = 44 }: { a: OndoAsset; size?: number }) {
  const [failed, setFailed] = useState(false)
  if (failed || !a.logoURI) {
    return (
      <div
        className="rounded-full flex items-center justify-center font-bold shrink-0"
        style={{ width: size, height: size, background: `${a.color}22`, color: a.color, border: `1px solid ${a.color}55` }}
      >
        {a.ticker.slice(0, 2)}
      </div>
    )
  }
  return (
    <img
      src={a.logoURI}
      alt={a.ticker}
      width={size}
      height={size}
      className="rounded-full shrink-0 bg-hood-card object-cover"
      onError={() => setFailed(true)}
    />
  )
}

function Change({ v }: { v?: number }) {
  if (v === undefined || v === null || Number.isNaN(v)) return <span className="terminal-chip">—</span>
  const up = v >= 0
  return (
    <span className={`whitespace-nowrap font-mono text-xs font-semibold ${up ? 'text-up' : 'text-down'}`}>
      {up ? '▲' : '▼'} {Math.abs(v).toFixed(2)}%
    </span>
  )
}

function VenueTag({ d }: { d?: DexData }) {
  if (!d?.dexId) return null
  const v = d.version ? ` ${d.version}` : ''
  return <span className="terminal-chip border border-hood-line rounded px-1.5 py-0.5">{d.dexId}{v}</span>
}

function LaunchesSection() {
  const launches = useLaunches()
  const list = launches.data ?? []
  const markets = useLaunchPrices(list)
  const [sort, setSort] = useState<LaunchSort>('trending')
  const [page, setPage] = useState(0)
  const sorted = useMemo(() => [...list].sort((left, right) => {
    const leftMarket = markets[left.address.toLowerCase()]
    const rightMarket = markets[right.address.toLowerCase()]
    if (sort === 'mcap') return (rightMarket?.fdv ?? -1) - (leftMarket?.fdv ?? -1)
    if (sort === 'new') {
      const leftCreated = leftMarket?.poolCreatedAt ?? left.createdAt ?? 0
      const rightCreated = rightMarket?.poolCreatedAt ?? right.createdAt ?? 0
      return rightCreated - leftCreated
    }
    return (rightMarket?.volume24h ?? 0) - (leftMarket?.volume24h ?? 0)
      || Math.abs(rightMarket?.change24h ?? 0) - Math.abs(leftMarket?.change24h ?? 0)
  }), [list, markets, sort])
  const pageCount = Math.max(1, Math.ceil(sorted.length / LAUNCH_PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleLaunches = sorted.slice(currentPage * LAUNCH_PAGE_SIZE, (currentPage + 1) * LAUNCH_PAGE_SIZE)
  const pageNumbers = useMemo(() => {
    if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index)
    const last = pageCount - 1
    if (currentPage <= 3) return [0, 1, 2, 3, 4, -1, last]
    if (currentPage >= last - 3) return [0, -1, last - 4, last - 3, last - 2, last - 1, last]
    return [0, -1, currentPage - 1, currentPage, currentPage + 1, -1, last]
  }, [currentPage, pageCount])

  return (
    <section className="mt-10 mb-12 rounded-[2rem] border border-hood-line bg-hood-panel/30 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="terminal-chip">▸ launched on unistreet</div>
        <div className="flex rounded-full border border-hood-line bg-hood-card p-1">
          {([
            ['trending', 'Trending'],
            ['new', 'New Launches'],
            ['mcap', 'Top Mcaps'],
          ] as const).map(([value, label]) => (
            <button key={value} onClick={() => { setSort(value); setPage(0) }} className={`rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-wide transition-all ${sort === value ? 'bg-hood-green text-white' : 'text-hood-dim hover:text-hood-ink'}`}>
              {label}
            </button>
          ))}
        </div>
        <Link to="/launch" className="rounded-full border border-hood-line px-3 py-2 terminal-chip text-hood-accent hover:border-hood-green hover:bg-hood-green/5 sm:ml-auto">+ launch a token</Link>
      </div>
      {list.length === 0 ? (
        <div className="panel p-8 text-center">
          <p className="text-hood-dim text-sm">
            No community launches yet. <Link to="/launch" className="text-hood-accent hover:underline">Launch the first token paired with a stock →</Link>
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleLaunches.map((l) => {
            const m = markets[l.address.toLowerCase()]
            return (
              <Link key={l.address} to={`/token/${l.address}`} className="panel p-4 flex items-center gap-3 sm:gap-4 hover:border-hood-green/60 hover:shadow-glowSm hover:-translate-y-0.5 transition-all">
                <div className="flex w-full items-center gap-3 sm:gap-4">
                  {l.image ? (
                    <img src={l.image} alt="" className="w-11 h-11 rounded-full bg-hood-card object-cover shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-hood-card border border-hood-line flex items-center justify-center text-xs font-bold text-hood-dim shrink-0">{(l.symbol || '?').slice(0, 2)}</div>
                  )}
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <span className="truncate font-bold">{l.symbol || '—'}</span>
                      {m?.pairedTicker && (
                        <span className="shrink-0 font-mono text-[9px] font-semibold tracking-wide text-hood-accent/80">/{m.pairedTicker}</span>
                      )}
                    </div>
                    <div className="terminal-chip truncate">{l.name}</div>
                  </div>
                  <div className="ml-auto text-right shrink-0">
                    <div className="font-mono font-bold text-sm">{m?.priceUsd !== undefined ? formatUsd(m.priceUsd) : '—'}</div>
                    <div className="flex items-center justify-end gap-2">
                      <Change v={m?.change24h} />
                      <span className="terminal-chip">24h</span>
                    </div>
                    <div className="terminal-chip mt-0.5">{m?.fdv !== undefined ? `${formatUsd(m.fdv, { compact: true })} fdv` : '— fdv'}</div>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
      {sorted.length > LAUNCH_PAGE_SIZE && (
        <div className="mt-5 flex flex-col gap-3 border-t border-hood-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-center font-mono text-[9px] uppercase tracking-[0.16em] text-hood-faint sm:text-left">
            Showing {currentPage * LAUNCH_PAGE_SIZE + 1}–{Math.min((currentPage + 1) * LAUNCH_PAGE_SIZE, sorted.length)} of {sorted.length} launches
          </div>
          <nav aria-label="Launched token pages" className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage(Math.max(0, currentPage - 1))}
              disabled={currentPage === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hood-line bg-hood-card px-3 font-mono text-[9px] font-bold uppercase tracking-wider text-hood-dim transition-all hover:border-hood-green/50 hover:text-hood-accent disabled:pointer-events-none disabled:opacity-30"
              aria-label="Previous launch page"
            >
              <span aria-hidden>←</span><span className="hidden sm:inline">Prev</span>
            </button>
            {pageNumbers.map((pageNumber, index) => pageNumber === -1 ? (
              <span key={`ellipsis-${index}`} className="flex h-9 w-6 items-center justify-center font-mono text-xs text-hood-faint">…</span>
            ) : (
              <button
                key={pageNumber}
                type="button"
                onClick={() => setPage(pageNumber)}
                aria-label={`Launch page ${pageNumber + 1}`}
                aria-current={currentPage === pageNumber ? 'page' : undefined}
                className={`flex h-9 min-w-9 items-center justify-center rounded-full border px-2 font-mono text-[10px] font-bold transition-all ${currentPage === pageNumber ? 'border-hood-green bg-hood-green text-white shadow-glowSm' : 'border-hood-line bg-hood-card text-hood-dim hover:border-hood-green/50 hover:text-hood-accent'}`}
              >
                {pageNumber + 1}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage(Math.min(pageCount - 1, currentPage + 1))}
              disabled={currentPage === pageCount - 1}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hood-line bg-hood-card px-3 font-mono text-[9px] font-bold uppercase tracking-wider text-hood-dim transition-all hover:border-hood-green/50 hover:text-hood-accent disabled:pointer-events-none disabled:opacity-30"
              aria-label="Next launch page"
            >
              <span className="hidden sm:inline">Next</span><span aria-hidden>→</span>
            </button>
          </nav>
        </div>
      )}
    </section>
  )
}

export default function Discover() {
  const prices = useDexPrices()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('volume')

  const d = (s: string) => prices.data?.[s]

  // Assets the admin ADDED to the V2 pairing registry (WBTC/DOGE/SHIB/PEPE…) that aren't already a
  // curated Ondo market — listed here with live DexScreener data so users can browse/launch against them.
  const CURATED = useMemo(() => new Set(PAIR_ASSETS.map((p) => p.token.toLowerCase())), [])
  const pairsQ = useV2Pairs()
  const extraPairs = useMemo(
    () => (pairsQ.data ?? []).filter((p) => !CURATED.has(p.token.toLowerCase())),
    [pairsQ.data, CURATED],
  )
  const extraAddrs = useMemo(() => extraPairs.map((p) => p.token), [extraPairs])
  const extraMarkets = useTokenMarkets(extraAddrs)
  const extraAssets = useMemo<OndoAsset[]>(
    () =>
      extraPairs.map((p) => ({
        symbol: p.token.toLowerCase(),
        ticker: p.ticker,
        name: p.name && p.name !== p.ticker ? p.name : p.ticker,
        kind: 'token',
        sector: 'Pairing token',
        token: p.token,
        decimals: p.decimals,
        color: '#8AA0FF',
        logoURI: TOKEN_LOGOS[p.ticker.toUpperCase()] ?? extraMarkets.data?.[p.token.toLowerCase()]?.imageUrl ?? '',
      })),
    [extraPairs, extraMarkets.data],
  )
  const allAssets = useMemo(() => [...ONDO_ASSETS, ...extraAssets], [extraAssets])
  const marketOf = (a: OndoAsset): DexData | undefined =>
    a.kind === 'token' ? extraMarkets.data?.[a.token.toLowerCase()] : prices.data?.[a.symbol]

  const rows = useMemo(() => {
    let list = allAssets
    if (filter !== 'all') list = list.filter((a) => a.kind === filter)
    if (query.trim()) {
      const q = query.trim().toLowerCase()
      list = list.filter(
        (a) => a.ticker.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || a.sector.toLowerCase().includes(q),
      )
    }
    return [...list].sort((a, b) => {
      const da = a.kind === 'token' ? extraMarkets.data?.[a.token.toLowerCase()] : prices.data?.[a.symbol]
      const db = b.kind === 'token' ? extraMarkets.data?.[b.token.toLowerCase()] : prices.data?.[b.symbol]
      if (sort === 'price') return (db?.price ?? -1) - (da?.price ?? -1)
      if (sort === 'change') return (db?.change24h ?? -Infinity) - (da?.change24h ?? -Infinity)
      if (sort === 'volume') return (db?.volume24h ?? -1) - (da?.volume24h ?? -1)
      return a.ticker.localeCompare(b.ticker)
    })
  }, [filter, query, sort, allAssets, prices.data, extraMarkets.data])

  const { gainers, losers } = useMemo(() => {
    const ranked = ONDO_ASSETS.map((a) => ({ a, ch: prices.data?.[a.symbol]?.change24h }))
      .filter((x): x is { a: OndoAsset; ch: number } => x.ch !== undefined && !Number.isNaN(x.ch))
    return {
      gainers: [...ranked].filter((x) => x.ch > 0).sort((x, y) => y.ch - x.ch).slice(0, 3),
      losers: [...ranked].filter((x) => x.ch < 0).sort((x, y) => x.ch - y.ch).slice(0, 3),
    }
  }, [prices.data])

  return (
    <div>
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="terminal-chip">▸ markets<span className="animate-blink">_</span></div>
          <span className="flex items-center gap-1.5 terminal-chip text-hood-accent">
            <span className="w-1.5 h-1.5 rounded-full bg-hood-green animate-pulseGlow" />
            live prices
          </span>
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight">
          Wall Street, <span className="text-lime-gradient">onchain</span>.
        </h1>
        <p className="text-hood-dim mt-3 max-w-2xl">
          Trade stocks with any asset. {ONDO_ASSETS.length}+ tokenized US stocks &amp; ETFs on Ethereum — permissionless,
          no account, your wallet only. Prices live from onchain Uniswap pools; assets by Ondo Finance.
        </p>
      </div>

      {(gainers.length > 0 || losers.length > 0) && (
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[
            { label: 'top gainers · 24h', tone: 'up' as const, items: gainers },
            { label: 'top losers · 24h', tone: 'down' as const, items: losers },
          ].map(({ label, tone, items }) =>
            items.length === 0 ? null : (
              <div key={label} className="min-w-0">
                <div className="terminal-chip mb-2">
                  <span className={tone === 'up' ? 'text-up' : 'text-down'}>{tone === 'up' ? '▲' : '▼'}</span> {label}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {items.map(({ a, ch }) => (
                    <Link key={a.symbol} to={`/trade/${a.symbol}`} className="panel flex min-w-0 items-center gap-2.5 p-3 transition-all hover:shadow-glowSm">
                      <TokenLogo a={a} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <div className="truncate text-sm font-bold">{a.ticker}</div>
                          <Change v={ch} />
                        </div>
                        <div className="font-mono text-xs text-hood-dim">{formatUsd(d(a.symbol)?.price)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ),
          )}
        </div>
      )}

      <LaunchesSection />

      <div className="flex items-end justify-between gap-4 mb-4">
        <div>
          <div className="terminal-chip mb-1">▸ listed markets</div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold">Browse stocks &amp; ETFs</h2>
        </div>
        <span className="terminal-chip hidden sm:block">{allAssets.length} live assets</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-6 rounded-[1.75rem] border border-hood-line bg-hood-panel/30 p-2 sm:p-3">
        <div className="relative flex-1 min-w-[220px]">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-hood-faint font-mono">⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ticker, name, or sector…"
            className="w-full bg-hood-card border border-hood-line rounded-full pl-10 pr-4 py-2.5 text-sm outline-none focus:border-hood-green transition-colors placeholder:text-hood-faint"
          />
        </div>
        <div className="flex gap-1 bg-hood-card border border-hood-line rounded-full p-1">
          {(['all', 'stock', 'etf', ...(extraAssets.length ? (['token'] as Filter[]) : [])] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-1.5 rounded-full text-xs font-mono uppercase tracking-wide transition-all ${
                filter === f ? 'bg-hood-green text-white font-bold' : 'text-hood-dim hover:text-hood-ink'
              }`}
            >
              {f === 'all' ? 'All' : f === 'token' ? 'Others' : f + 's'}
            </button>
          ))}
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="bg-hood-card border border-hood-line rounded-full px-4 py-2.5 text-xs font-mono text-hood-dim outline-none focus:border-hood-green"
        >
          <option value="volume">Sort: Volume</option>
          <option value="change">Sort: 24h Change</option>
          <option value="price">Sort: Price</option>
          <option value="name">Sort: A→Z</option>
        </select>
      </div>

      {prices.isError && (
        <div className="panel border-hood-red/50 p-4 mb-5 text-sm text-hood-red font-mono">
          ⚠ price feed unavailable — retrying…
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {rows.map((a) => {
          const x = marketOf(a)
          return (
            <Link
              key={a.symbol}
              to={`/trade/${a.kind === 'token' ? a.token : a.symbol}`}
              className="panel p-4 flex items-center gap-3 sm:gap-4 hover:border-hood-green/60 hover:shadow-glowSm hover:-translate-y-0.5 transition-all group"
            >
              <TokenLogo a={a} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold">{a.ticker}</span>
                  <span className="terminal-chip border border-hood-line rounded px-1.5 py-0.5">{a.kind}</span>
                  <VenueTag d={x} />
                </div>
                <div className="text-sm text-hood-dim truncate">{a.name}</div>
                <div className="terminal-chip mt-0.5 truncate">
                  {x?.volume24h ? `vol $${formatQty(x.volume24h, 0)} · ` : ''}
                  {x?.liquidity ? `liq $${formatQty(x.liquidity, 0)}` : a.sector}
                </div>
              </div>
              <div className="text-right w-24 sm:w-28 shrink-0">
                {prices.isLoading && !x ? (
                  <div className="h-6 w-20 ml-auto rounded bg-hood-line/60 animate-pulse" />
                ) : (
                  <div className="font-mono font-bold text-lg">{formatUsd(x?.price)}</div>
                )}
                <Change v={x?.change24h} />
              </div>
            </Link>
          )
        })}
      </div>

      {rows.length === 0 && (
        <div className="panel p-10 text-center text-hood-dim font-mono text-sm">no assets match “{query}”</div>
      )}
    </div>
  )
}
