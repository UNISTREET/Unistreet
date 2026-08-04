export function feedToNumber(answer: bigint, feedDecimals: number): number {
  return Number(answer) / 10 ** feedDecimals
}

export function tokenToNumber(amount: bigint, decimals = 18): number {

  return Number(amount / 10n ** BigInt(Math.max(0, decimals - 8))) / 1e8
}

const SUBSCRIPT_DIGITS = '₀₁₂₃₄₅₆₇₈₉'

function formatTinyUsd(value: number): string {
  const absolute = Math.abs(value)
  const [mantissa, exponent] = absolute.toExponential(1).split('e')
  const zeroCount = Math.max(1, Math.abs(Number(exponent)) - 1)
  const significant = mantissa.replace('.', '')
  const subscript = String(zeroCount).replace(/\d/g, (digit) => SUBSCRIPT_DIGITS[Number(digit)])
  return `${value < 0 ? '-$' : '$'}0.0${subscript}${significant}`
}

export function formatUsd(value: number | undefined | null, opts?: { compact?: boolean }): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  if (value !== 0 && Math.abs(value) < 0.0001) return formatTinyUsd(value)
  if (opts?.compact && Math.abs(value) >= 1_000_000) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
    }).format(value)
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(value) < 1 ? 4 : 2,
  }).format(value)
}

export function formatQty(value: number | undefined | null, maxDigits = 6): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDigits }).format(value)
}

export function formatPct(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

export function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

export function timeAgo(unixSeconds: number | bigint | undefined, nowMs: number = Date.now()): string {
  if (!unixSeconds) return '—'
  const s = Math.max(0, Math.floor(nowMs / 1000 - Number(unixSeconds)))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
