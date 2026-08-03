import { useEffect, useMemo, useRef } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'

interface PricePoint {
  t: number
  priceUsd?: number
}

const CANDLE_SECONDS = 5 * 60

function candlesFrom(points: PricePoint[], fallbackPriceUsd?: number): CandlestickData<UTCTimestamp>[] {
  const trades = points
    .filter((point): point is { t: number; priceUsd: number } => typeof point.priceUsd === 'number' && point.priceUsd > 0)
    .sort((left, right) => left.t - right.t)

  if (trades.length === 0) {
    if (!fallbackPriceUsd || fallbackPriceUsd <= 0) return []
    const time = (Math.floor(Date.now() / 1000 / CANDLE_SECONDS) * CANDLE_SECONDS) as UTCTimestamp
    return [{ time, open: fallbackPriceUsd, high: fallbackPriceUsd, low: fallbackPriceUsd, close: fallbackPriceUsd }]
  }

  const latestBlock = trades[trades.length - 1].t
  const now = Math.floor(Date.now() / 1000)
  const candles = new Map<number, CandlestickData<UTCTimestamp>>()

  for (const trade of trades) {
    const estimatedTime = now - (latestBlock - trade.t) * 12
    const bucket = Math.floor(estimatedTime / CANDLE_SECONDS) * CANDLE_SECONDS
    const existing = candles.get(bucket)
    if (existing) {
      existing.high = Math.max(existing.high, trade.priceUsd)
      existing.low = Math.min(existing.low, trade.priceUsd)
      existing.close = trade.priceUsd
    } else {
      candles.set(bucket, {
        time: bucket as UTCTimestamp,
        open: trade.priceUsd,
        high: trade.priceUsd,
        low: trade.priceUsd,
        close: trade.priceUsd,
      })
    }
  }

  return [...candles.values()]
}

function themeColors() {
  const styles = getComputedStyle(document.documentElement)
  const color = (name: string, fallback: string) => {
    const value = styles.getPropertyValue(name).trim()
    return value ? `rgb(${value})` : fallback
  }
  return {
    ink: color('--hood-ink', '#f2ede3'),
    dim: color('--hood-dim', '#a89e92'),
    line: color('--hood-line', '#2e2721'),
    up: color('--chart-up', '#3cac70'),
    down: color('--chart-down', '#e04e44'),
  }
}

function priceFormat(value?: number) {
  if (!value || value <= 0) return { type: 'price' as const, precision: 8, minMove: 0.00000001 }
  if (value >= 1) return { type: 'price' as const, precision: 2, minMove: 0.01 }
  if (value >= 0.01) return { type: 'price' as const, precision: 4, minMove: 0.0001 }
  return { type: 'price' as const, precision: 8, minMove: 0.00000001 }
}

export function PriceChart({ series, fallbackPriceUsd, label }: { series: PricePoint[]; fallbackPriceUsd?: number; label: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi>()
  const candleRef = useRef<ISeriesApi<'Candlestick'>>()
  const candles = useMemo(() => candlesFrom(series, fallbackPriceUsd), [fallbackPriceUsd, series])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const colors = themeColors()
    const chart = createChart(container, {
      autoSize: true,
      height: 300,
      layout: {
        attributionLogo: true,
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.dim,
        fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
      },
      grid: {
        vertLines: { color: colors.line },
        horzLines: { color: colors.line },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.14, bottom: 0.12 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 2,
        barSpacing: 18,
      },
    })
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: colors.up,
      downColor: colors.down,
      wickUpColor: colors.up,
      wickDownColor: colors.down,
      borderVisible: false,
      priceFormat: priceFormat(fallbackPriceUsd),
    })
    chartRef.current = chart
    candleRef.current = candleSeries

    const syncTheme = () => {
      const next = themeColors()
      chart.applyOptions({
        layout: { textColor: next.dim },
        grid: { vertLines: { color: next.line }, horzLines: { color: next.line } },
      })
      candleSeries.applyOptions({
        upColor: next.up,
        downColor: next.down,
        wickUpColor: next.up,
        wickDownColor: next.down,
      })
    }
    const themeObserver = new MutationObserver(syncTheme)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    return () => {
      themeObserver.disconnect()
      chart.remove()
      chartRef.current = undefined
      candleRef.current = undefined
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    const candleSeries = candleRef.current
    if (!chart || !candleSeries) return
    candleSeries.setData(candles)
    const latestPrice = candles.length ? candles[candles.length - 1].close : fallbackPriceUsd
    candleSeries.applyOptions({ priceFormat: priceFormat(latestPrice) })
    chart.timeScale().fitContent()
  }, [candles, fallbackPriceUsd])

  return (
    <div className="relative h-[250px] sm:h-[300px] overflow-hidden rounded-2xl border border-hood-line bg-hood-panel/40">
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5 sm:left-3 sm:top-3 sm:gap-2">
        <span className="rounded-md border border-hood-line bg-hood-card/90 px-2 py-1 font-mono text-[10px] font-bold tracking-wide text-hood-ink">{label}</span>
        <span className="flex items-center gap-1 rounded-md border border-hood-line bg-hood-card/90 px-2 py-1 font-mono text-[9px] uppercase tracking-widest text-hood-dim">
          <span className="h-1.5 w-1.5 rounded-full bg-up animate-pulse" /> live · 5m
        </span>
      </div>
      <div ref={containerRef} className="h-full w-full" />
      {candles.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center terminal-chip">waiting for the first pool price…</div>
      )}
    </div>
  )
}
