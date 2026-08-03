import { useEffect, useMemo, useRef, useState } from 'react'
import { formatUnits } from 'viem'
import {
  CandlestickSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'

interface PricePoint {
  t: number
  ts?: number
  priceUsd?: number
  volumeUsd?: number
}

const TIMEFRAMES = [
  { k: '1m', s: 60 },
  { k: '5m', s: 300 },
  { k: '15m', s: 900 },
  { k: '1h', s: 3600 },
  { k: '4h', s: 14400 },
  { k: '1D', s: 86400 },
] as const

function fmtValue(v: number) {
  if (!v || v <= 0) return '—'
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `$${(v / 1e3).toFixed(2)}K`
  if (v >= 1) return `$${v.toFixed(2)}`
  if (v >= 0.01) return `$${v.toFixed(4)}`
  return `$${v.toPrecision(3)}`
}

// Candle values are ALWAYS the token price (small numbers). For MCap we don't inflate the data — we
// just multiply inside the axis/crosshair label. That keeps lightweight-charts' scale math on small
// values (fast) instead of choking on price × total-supply.
function priceFormat(price: number, mcap: boolean, supplyNum: number) {
  if (mcap) {
    const mm = price >= 1 ? 0.01 : price >= 0.01 ? 0.0001 : 0.00000001
    return { type: 'custom' as const, formatter: (v: number) => fmtValue(v * supplyNum), minMove: mm }
  }
  if (!price || price <= 0) return { type: 'price' as const, precision: 8, minMove: 0.00000001 }
  if (price >= 1) return { type: 'price' as const, precision: 2, minMove: 0.01 }
  if (price >= 0.01) return { type: 'price' as const, precision: 4, minMove: 0.0001 }
  return { type: 'price' as const, precision: 8, minMove: 0.00000001 }
}

function build(points: PricePoint[], tfSec: number, fallback?: number) {
  const pts = points
    .filter((p): p is PricePoint & { ts: number; priceUsd: number } => typeof p.priceUsd === 'number' && p.priceUsd > 0 && typeof p.ts === 'number')
    .sort((a, b) => a.ts - b.ts)

  if (pts.length === 0) {
    if (!fallback || fallback <= 0) return { candles: [] as CandlestickData<UTCTimestamp>[], vols: [] as { time: number; value: number }[] }
    const time = Math.floor(Date.now() / 1000 / tfSec) * tfSec
    return { candles: [{ time: time as UTCTimestamp, open: fallback, high: fallback, low: fallback, close: fallback }], vols: [{ time, value: 0 }] }
  }

  const cMap = new Map<number, CandlestickData<UTCTimestamp>>()
  const vMap = new Map<number, number>()
  for (const p of pts) {
    const v = p.priceUsd
    const bucket = Math.floor(p.ts / tfSec) * tfSec
    const c = cMap.get(bucket)
    if (c) {
      c.high = Math.max(c.high, v)
      c.low = Math.min(c.low, v)
      c.close = v
    } else {
      cMap.set(bucket, { time: bucket as UTCTimestamp, open: v, high: v, low: v, close: v })
    }
    vMap.set(bucket, (vMap.get(bucket) ?? 0) + (p.volumeUsd ?? 0))
  }
  const candles = [...cMap.values()]
  const vols = candles.map((c) => ({ time: c.time as number, value: vMap.get(c.time as number) ?? 0 }))
  return { candles, vols }
}

function themeColors() {
  const styles = getComputedStyle(document.documentElement)
  const color = (name: string, fallback: string) => {
    const v = styles.getPropertyValue(name).trim()
    return v ? `rgb(${v})` : fallback
  }
  const rgba = (name: string, a: number, fallback: string) => {
    const v = styles.getPropertyValue(name).trim()
    return v ? `rgba(${v.replace(/\s+/g, ',')}, ${a})` : fallback
  }
  return {
    dim: color('--hood-dim', '#a89e92'),
    line: color('--hood-line', '#2e2721'),
    up: color('--chart-up', '#3cac70'),
    down: color('--chart-down', '#e04e44'),
    upFaint: rgba('--chart-up', 0.32, 'rgba(60,172,112,0.32)'),
    downFaint: rgba('--chart-down', 0.32, 'rgba(224,78,68,0.32)'),
  }
}

export function PriceChart({
  series,
  fallbackPriceUsd,
  label,
  totalSupply,
}: {
  series: PricePoint[]
  fallbackPriceUsd?: number
  label: string
  totalSupply?: bigint
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi>()
  const candleRef = useRef<ISeriesApi<'Candlestick'>>()
  const volRef = useRef<ISeriesApi<'Histogram'>>()

  const [tf, setTf] = useState(2)
  const [mcap, setMcap] = useState(false)
  const [readout, setReadout] = useState<CandlestickData<UTCTimestamp>>()
  const fittedTf = useRef(-1)

  const supplyNum = useMemo(() => (totalSupply ? Number(formatUnits(totalSupply, 18)) : 0), [totalSupply])
  const mult = mcap && supplyNum > 0 ? supplyNum : 1
  const { candles, vols } = useMemo(() => build(series, TIMEFRAMES[tf].s, fallbackPriceUsd), [series, tf, fallbackPriceUsd])
  const last = candles.length ? candles[candles.length - 1] : undefined

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const c = themeColors()
    const chart = createChart(container, {
      autoSize: true,
      height: 320,
      layout: { attributionLogo: false, background: { type: ColorType.Solid, color: 'transparent' }, textColor: c.dim, fontFamily: 'IBM Plex Mono, ui-monospace, monospace' },
      grid: { vertLines: { color: c.line }, horzLines: { color: c.line } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.28 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3, barSpacing: 9 },
    })
    const candleSeries = chart.addSeries(CandlestickSeries, { upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down, borderVisible: false })
    const volSeries = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, color: c.upFaint })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    chartRef.current = chart
    candleRef.current = candleSeries
    volRef.current = volSeries

    chart.subscribeCrosshairMove((param) => {
      setReadout(param.time ? (param.seriesData.get(candleSeries) as CandlestickData<UTCTimestamp> | undefined) : undefined)
    })

    const sync = () => {
      const n = themeColors()
      chart.applyOptions({ layout: { textColor: n.dim }, grid: { vertLines: { color: n.line }, horzLines: { color: n.line } } })
      candleSeries.applyOptions({ upColor: n.up, downColor: n.down, wickUpColor: n.up, wickDownColor: n.down })
    }
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    return () => {
      obs.disconnect()
      chart.remove()
      chartRef.current = undefined
      candleRef.current = undefined
      volRef.current = undefined
    }
  }, [])

  // data changes → set candles + volume
  useEffect(() => {
    const chart = chartRef.current
    const candleSeries = candleRef.current
    const volSeries = volRef.current
    if (!chart || !candleSeries || !volSeries) return
    const c = themeColors()
    candleSeries.setData(candles)
    const cByTime = new Map(candles.map((k) => [k.time as number, k]))
    volSeries.setData(
      vols.map((v): HistogramData<UTCTimestamp> => {
        const k = cByTime.get(v.time)
        return { time: v.time as UTCTimestamp, value: v.value, color: k && k.close >= k.open ? c.upFaint : c.downFaint }
      }),
    )
    // Only reset the view when the timeframe changes (or on first data) — not on every live refetch,
    // which would yank the user's zoom/pan and force a full re-layout each tick.
    if (fittedTf.current !== tf && candles.length) {
      chart.timeScale().fitContent()
      fittedTf.current = tf
    }
  }, [candles, vols, tf])

  // metric toggle → only relabel the axis (candles stay in price), so it's instant
  useEffect(() => {
    candleRef.current?.applyOptions({ priceFormat: priceFormat(last ? last.close : fallbackPriceUsd ?? 0, mcap, supplyNum) })
  }, [mcap, supplyNum, last, fallbackPriceUsd])

  const shown = readout ?? last
  const chg = shown ? ((shown.close - shown.open) / shown.open) * 100 : undefined
  const up = (chg ?? 0) >= 0

  return (
    <div className="rounded-2xl border border-hood-line bg-hood-panel/40 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-hood-line/70 px-2.5 py-2">
        <div className="flex items-center gap-1 rounded-lg border border-hood-line bg-hood-card/60 p-0.5">
          {TIMEFRAMES.map((t, i) => (
            <button key={t.k} onClick={() => setTf(i)} className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold transition-colors ${tf === i ? 'bg-hood-green/15 text-hood-accent' : 'text-hood-dim hover:text-hood-ink'}`}>{t.k}</button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-hood-line bg-hood-card/60 p-0.5">
          {(['price', 'mcap'] as const).map((m) => (
            <button key={m} onClick={() => setMcap(m === 'mcap')} disabled={m === 'mcap' && supplyNum <= 0} className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold uppercase transition-colors disabled:opacity-30 ${((m === 'mcap') === mcap) ? 'bg-hood-green/15 text-hood-accent' : 'text-hood-dim hover:text-hood-ink'}`}>{m}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2 font-mono text-[10px]">
          <span className="rounded-md border border-hood-line bg-hood-card/70 px-2 py-1 font-bold tracking-wide text-hood-ink">{label}{mcap ? ' · MCAP' : ''}</span>
          {shown && (
            <span className="hidden sm:flex items-center gap-1.5 text-hood-dim tnum">
              <span>O {fmtValue(shown.open * mult)}</span><span>H {fmtValue(shown.high * mult)}</span><span>L {fmtValue(shown.low * mult)}</span><span>C {fmtValue(shown.close * mult)}</span>
              {chg !== undefined && <span className={up ? 'text-up' : 'text-down'}>{up ? '▲' : '▼'} {Math.abs(chg).toFixed(2)}%</span>}
            </span>
          )}
        </div>
      </div>
      <div className="relative h-[280px] sm:h-[320px]">
        <div ref={containerRef} className="h-full w-full" />
        {candles.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center terminal-chip">waiting for the first pool price…</div>
        )}
      </div>
    </div>
  )
}
