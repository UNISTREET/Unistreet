import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { encodeFunctionData, formatUnits, isAddress, parseUnits, type Address } from 'viem'
import { useAccount, useBalance, useReadContracts, useWaitForTransactionReceipt, useWriteContract } from 'wagmi'
import { erc20Abi } from '../abi/erc20'
import { swapRouter02Abi } from '../abi/v3'
import { V3_SWAP_ROUTER } from '../config/uniswapEth'
import { ADDRESS_THIS } from '../lib/v3route'
import { ONDO_BY_SYMBOL, ONDO_ASSETS, USDC, type OndoAsset } from '../config/ondo'
import { useDexPrices } from '../hooks/useDexPrices'
import { useLaunches } from '../hooks/useLaunches'
import { useLaunchPrices } from '../hooks/useLaunchPrices'
import { useTradeQuote, type Cash } from '../hooks/useTradeQuote'
import { useTokenMarkets } from '../hooks/useTokenMarkets'
import { useV2Pairs } from '../hooks/useV2Pairs'
import { formatUsd, formatQty } from '../lib/format'
import { useToast } from '../components/Toaster'
import { OtherTokenSwap } from '../components/OtherTokenSwap'

type Mode = 'buy' | 'sell'
const EXPLORER = 'https://etherscan.io'
const SLIPPAGES = [0.5, 1, 2, 3]

function TokenPicker() {
  const launches = useLaunches()
  const list = (launches.data ?? []).slice(0, 9)
  const prices = useLaunchPrices(list)
  return (
    <div className="mx-auto max-w-3xl">
      <div className="terminal-chip mb-2">▸ TRADE<span className="animate-blink">_</span></div>
      <div className="panel overflow-hidden">
        <div className="border-b border-hood-line bg-hood-panel/45 px-4 py-4 sm:px-6 sm:py-5">
          <h1 className="font-display text-2xl font-bold text-hood-ink sm:text-3xl">Choose a market</h1>
          <p className="mt-1 text-sm text-hood-dim">Trade tokenized stocks or discover launches from the street.</p>
        </div>

        <div className="p-4 sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <span className="terminal-chip">TOKENIZED MARKETS</span>
          <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-hood-faint">UNISWAP V3</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ONDO_ASSETS.map((a) => (
            <Link key={a.symbol} to={`/trade/${a.symbol}`} className="group flex items-center gap-2.5 rounded-xl border border-hood-line bg-hood-card/55 p-3 transition-all hover:-translate-y-0.5 hover:border-hood-green/60 hover:bg-hood-green/5">
              <img src={a.logoURI} alt="" className="h-8 w-8 rounded-full bg-hood-card sm:h-9 sm:w-9" />
              <div className="min-w-0">
                <div className="font-bold text-sm text-hood-ink">{a.ticker}</div>
                <div className="truncate font-mono text-[8px] uppercase tracking-wider text-hood-faint">STOCK MARKET</div>
              </div>
            </Link>
          ))}
        </div>

        {list.length > 0 && (
          <div className="mt-7 border-t border-hood-line/70 pt-5">
            <div className="mb-3 flex items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-hood-ink">Unistreet Launches</h2>
                  <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-hood-faint"><span className="h-1.5 w-1.5 rounded-full bg-up" /> LIVE</span>
                </div>
                <p className="mt-0.5 text-xs text-hood-dim">Community tokens with instant onchain swaps.</p>
              </div>
              <Link to="/launch" className="shrink-0 rounded-full border border-hood-green/35 bg-hood-green/5 px-3 py-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-hood-accent transition-colors hover:bg-hood-green/15">+ LAUNCH</Link>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((l) => {
                const m = prices[l.address.toLowerCase()]
                const change = m?.change24h
                return (
                  <Link key={l.address} to={`/token/${l.address}`} className="group rounded-2xl border border-hood-line bg-hood-card/55 p-3.5 transition-all hover:-translate-y-0.5 hover:border-hood-green/60 hover:bg-hood-green/5 hover:shadow-glowSm">
                    <div className="flex items-center gap-3">
                    {l.image ? (
                      <img src={l.image} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-hood-card object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hood-line bg-hood-card text-[10px] font-bold text-hood-dim">{(l.symbol || '?').slice(0, 2)}</div>
                    )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-sm text-hood-ink" title={l.symbol}>{l.symbol || '—'}</div>
                        <div className="mt-0.5 truncate text-[11px] text-hood-dim" title={l.name}>{l.name || 'Unistreet launch'}</div>
                      </div>
                      <div className={`shrink-0 rounded-full border px-2 py-1 font-mono text-[9px] font-bold ${change === undefined ? 'border-hood-line text-hood-faint' : change >= 0 ? 'border-up/25 bg-up/10 text-up' : 'border-down/25 bg-down/10 text-down'}`}>
                        {change === undefined ? '—' : `${change >= 0 ? '+' : '-'}${Math.abs(change).toFixed(2)}%`}
                      </div>
                    </div>
                    <div className="mt-3 flex items-end justify-between border-t border-hood-line/50 pt-2.5">
                      <div>
                        <div className="font-mono text-[8px] uppercase tracking-wider text-hood-faint">PRICE</div>
                        <div className="mt-0.5 font-mono text-xs font-bold tnum text-hood-ink">{m?.priceUsd !== undefined ? formatUsd(m.priceUsd) : '—'}</div>
                      </div>
                      <span className="font-mono text-[8px] font-bold uppercase tracking-[0.16em] text-hood-accent opacity-70 transition-opacity group-hover:opacity-100">OPEN →</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}

function StockSelect({ current }: { current: OndoAsset }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-block shrink-0">
      <button onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 font-mono font-bold border border-hood-line rounded-full pl-1.5 pr-2.5 py-1 text-sm hover:border-hood-green transition-colors">
        <img src={current.logoURI} alt="" className="w-5 h-5 rounded-full" />
        {current.ticker}
        <span className="text-hood-dim text-xs">▾</span>
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} aria-label="close" />
          <div className="absolute right-0 top-full mt-2 w-64 panel p-2 z-50 shadow-glow max-h-80 overflow-y-auto">
            <div className="terminal-chip px-2 py-1.5">select stock</div>
            {ONDO_ASSETS.map((a) => (
              <Link key={a.symbol} to={`/trade/${a.symbol}`} onClick={() => setOpen(false)}
                className={`flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-hood-line/50 transition-colors ${a.symbol === current.symbol ? 'bg-hood-green/10' : ''}`}>
                <img src={a.logoURI} alt="" className="w-6 h-6 rounded-full bg-hood-card" />
                <span className="font-bold text-sm">{a.ticker}</span>
                <span className="terminal-chip truncate ml-1">{a.name}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </span>
  )
}

function Panel({ asset }: { asset: OndoAsset }) {
  const { address, isConnected } = useAccount()
  const toast = useToast()
  const prices = useDexPrices()
  const spot = prices.data?.[asset.symbol]?.price
  const [mode, setMode] = useState<Mode>('buy')
  const [cash, setCash] = useState<Cash>('USDC')
  const [amount, setAmount] = useState('')
  const [slippage, setSlippage] = useState(1)
  const [pickerOpen, setPickerOpen] = useState(false)
  const pending = useRef<{ kind: Mode; amount: string } | null>(null)

  const cashDec = cash === 'USDC' ? 6 : 18
  const inDec = mode === 'buy' ? cashDec : 18
  const outDec = mode === 'buy' ? 18 : cashDec

  const amountInWei = useMemo(() => {
    try { return amount ? parseUnits(amount, inDec) : 0n } catch { return 0n }
  }, [amount, inDec])

  const quote = useTradeQuote(mode, cash, asset.token, amountInWei)
  const amountOut = quote.data?.amountOut
  const minOut = amountOut !== undefined ? (amountOut * BigInt(Math.round((100 - slippage) * 100))) / 10000n : undefined

  const eth = useBalance({ address })
  const pos = useReadContracts({
    contracts: address
      ? [
          { address: USDC.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
          { address: USDC.address, abi: erc20Abi, functionName: 'allowance', args: [address, V3_SWAP_ROUTER] },
          { address: asset.token, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
          { address: asset.token, abi: erc20Abi, functionName: 'allowance', args: [address, V3_SWAP_ROUTER] },
        ]
      : [],
    query: { enabled: Boolean(address), refetchInterval: 15_000 },
  })
  const usdcBal = (pos.data?.[0]?.result as bigint | undefined) ?? 0n
  const usdcAllow = (pos.data?.[1]?.result as bigint | undefined) ?? 0n
  const tokBal = (pos.data?.[2]?.result as bigint | undefined) ?? 0n
  const tokAllow = (pos.data?.[3]?.result as bigint | undefined) ?? 0n
  const ethBal = eth.data?.value ?? 0n

  const balIn = mode === 'buy' ? (cash === 'USDC' ? usdcBal : ethBal) : tokBal
  const insufficient = amountInWei > balIn
  // ETH-in needs no approval (native); USDC-in and token-in (sell) do
  const needsApproval =
    mode === 'buy'
      ? cash === 'USDC' && usdcAllow < amountInWei
      : tokAllow < amountInWei

  const approve = useWriteContract()
  const action = useWriteContract()
  const approveRcpt = useWaitForTransactionReceipt({ hash: approve.data })
  const actionRcpt = useWaitForTransactionReceipt({ hash: action.data })
  const approving = approve.isPending || approveRcpt.isLoading
  const acting = action.isPending || actionRcpt.isLoading
  const busy = approving || acting

  function doSwap() {
    if (!address || amountOut === undefined || minOut === undefined || !quote.data) return
    const r = quote.data
    if (mode === 'buy') {
      if (cash === 'USDC') {
        action.writeContract({ address: V3_SWAP_ROUTER, abi: swapRouter02Abi, functionName: 'exactInputSingle',
          args: [{ tokenIn: USDC.address, tokenOut: asset.token, fee: r.fee!, recipient: address, amountIn: amountInWei, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }] })
      } else {
        action.writeContract({ address: V3_SWAP_ROUTER, abi: swapRouter02Abi, functionName: 'exactInput',
          args: [{ path: r.path!, recipient: address, amountIn: amountInWei, amountOutMinimum: minOut }], value: amountInWei })
      }
    } else {
      if (cash === 'USDC') {
        action.writeContract({ address: V3_SWAP_ROUTER, abi: swapRouter02Abi, functionName: 'exactInputSingle',
          args: [{ tokenIn: asset.token, tokenOut: USDC.address, fee: r.fee!, recipient: address, amountIn: amountInWei, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }] })
      } else {
        const swapCall = encodeFunctionData({ abi: swapRouter02Abi, functionName: 'exactInput',
          args: [{ path: r.path!, recipient: ADDRESS_THIS, amountIn: amountInWei, amountOutMinimum: minOut }] })
        const unwrapCall = encodeFunctionData({ abi: swapRouter02Abi, functionName: 'unwrapWETH9', args: [minOut, address] })
        action.writeContract({ address: V3_SWAP_ROUTER, abi: swapRouter02Abi, functionName: 'multicall', args: [[swapCall, unwrapCall]] })
      }
    }
  }

  useEffect(() => {
    if (approveRcpt.isSuccess && pending.current) { approve.reset(); doSwap() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approveRcpt.isSuccess])

  useEffect(() => {
    if (!actionRcpt.isSuccess || !pending.current) return
    const p = pending.current
    toast.push({
      kind: 'success',
      title: p.kind === 'buy' ? `Bought ${asset.ticker}` : `Sold ${asset.ticker}`,
      body: p.kind === 'buy' ? `${p.amount} ${cash} → ${asset.ticker}` : `${p.amount} ${asset.ticker} → ${cash}`,
      link: action.data ? { href: `${EXPLORER}/tx/${action.data}`, label: 'view transaction' } : undefined,
    })
    pending.current = null
    action.reset()
    setAmount('')
    pos.refetch()
    eth.refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionRcpt.isSuccess])

  function submit() {
    if (!address) return
    pending.current = { kind: mode, amount }
    if (needsApproval) {
      const tokenToApprove = mode === 'buy' ? USDC.address : asset.token
      approve.writeContract({ address: tokenToApprove, abi: erc20Abi, functionName: 'approve', args: [V3_SWAP_ROUTER, amountInWei] })
    } else {
      doSwap()
    }
  }

  const outNum = amountOut !== undefined ? Number(formatUnits(amountOut, outDec)) : undefined
  const noRoute = amountInWei > 0n && quote.isFetched && !quote.data

  const cashLabel = cash
  const label = approving
    ? 'Approving…'
    : acting
      ? mode === 'buy' ? 'Buying…' : 'Selling…'
      : needsApproval
        ? `Approve ${mode === 'buy' ? cashLabel : asset.ticker}`
        : mode === 'buy' ? `Buy ${asset.ticker}` : `Sell ${asset.ticker}`
  const err = approve.error || action.error

  const balDisplay = mode === 'buy'
    ? cash === 'USDC' ? `${formatQty(Number(formatUnits(usdcBal, 6)), 2)} USDC` : `${formatQty(Number(formatUnits(ethBal, 18)), 4)} ETH`
    : `${formatQty(Number(formatUnits(tokBal, 18)), 4)} ${asset.ticker}`
  const inSym = mode === 'buy' ? cash : asset.ticker
  const outSym = mode === 'buy' ? asset.ticker : cash

  return (
    <div className="max-w-xl mx-auto">
      <Link to="/home" className="terminal-chip hover:text-hood-accent mb-4 inline-flex items-center gap-1.5">← all markets</Link>

      <div className="relative mb-4">
        <div className="panel p-5 flex items-center gap-3">
          <button onClick={() => setPickerOpen((v) => !v)} className="flex items-center gap-3 group -m-1 p-1 rounded-xl hover:bg-hood-line/30 transition-colors">
            <img src={asset.logoURI} alt="" className="w-11 h-11 rounded-full bg-hood-card" />
            <div className="text-left">
              <div className="font-extrabold text-xl flex items-center gap-1.5">
                {asset.ticker}
                <span className="text-hood-dim text-sm group-hover:text-hood-accent transition-colors">▾</span>
              </div>
              <div className="text-hood-dim text-sm">{asset.name}</div>
            </div>
          </button>
          <div className="ml-auto text-right">
            <div className="font-mono font-bold text-lg">{formatUsd(spot)}</div>
            <div className="terminal-chip">{asset.symbol} · onchain</div>
          </div>
        </div>
        {pickerOpen && (
          <>
            <button className="fixed inset-0 z-40 cursor-default" onClick={() => setPickerOpen(false)} aria-label="close" />
            <div className="absolute left-0 top-full mt-2 w-full sm:w-96 panel p-2 z-50 shadow-glow max-h-96 overflow-y-auto">
              <div className="terminal-chip px-2 py-1.5">switch market</div>
              {ONDO_ASSETS.map((a) => (
                <Link key={a.symbol} to={`/trade/${a.symbol}`} onClick={() => setPickerOpen(false)}
                  className={`flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-hood-line/50 transition-colors ${a.symbol === asset.symbol ? 'bg-hood-green/10' : ''}`}>
                  <img src={a.logoURI} alt="" className="w-7 h-7 rounded-full bg-hood-card" />
                  <div className="min-w-0">
                    <div className="font-bold text-sm">{a.ticker}</div>
                    <div className="terminal-chip truncate">{a.name}</div>
                  </div>
                  <div className="ml-auto font-mono text-xs text-hood-dim">{formatUsd(prices.data?.[a.symbol]?.price)}</div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="panel p-5 shadow-glow">
        <div className="grid grid-cols-2 gap-1 bg-hood-panel border border-hood-line rounded-full p-1 mb-4">
          {(['buy', 'sell'] as Mode[]).map((m) => (
            <button key={m} onClick={() => { setMode(m); setAmount('') }}
              className={`py-2 rounded-full font-bold text-sm uppercase tracking-wide font-mono transition-all ${
                mode === m ? (m === 'buy' ? 'bg-up text-white' : 'bg-down text-white') : 'text-hood-dim hover:text-hood-ink'
              }`}>{m}</button>
          ))}
        </div>

        <div className="flex items-center justify-between mb-3">
          <span className="terminal-chip">{mode === 'buy' ? 'pay with' : 'receive'}</span>
          <div className="flex gap-1 bg-hood-panel border border-hood-line rounded-full p-1">
            {(['USDC', 'ETH'] as Cash[]).map((c) => (
              <button key={c} onClick={() => { setCash(c); setAmount('') }}
                className={`px-3 py-1 rounded-full text-xs font-mono font-bold ${cash === c ? 'bg-hood-green/15 text-hood-accent border border-hood-green/40' : 'text-hood-dim'}`}>{c}</button>
            ))}
          </div>
        </div>

        <div className="bg-hood-panel rounded-2xl border border-hood-line p-4 mb-3">
          <div className="flex justify-between mb-2">
            <span className="terminal-chip">you {mode === 'buy' ? 'pay' : 'sell'}</span>
            <button className="terminal-chip hover:text-hood-accent tnum" onClick={() => setAmount(formatUnits(balIn, inDec))}>bal {balDisplay} · max</button>
          </div>
          <div className="flex items-center gap-3">
            <input inputMode="decimal" placeholder="0.00" value={amount}
              onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className="input-amount" />
            {inSym === asset.ticker ? (
              <StockSelect current={asset} />
            ) : (
              <span className="flex items-center gap-2 font-mono font-bold border border-hood-line rounded-full px-3 py-1.5 text-sm shrink-0">
                <span className="w-5 h-5 rounded-full bg-hood-green/20 border border-hood-green/50 flex items-center justify-center text-[10px] text-hood-accent">{inSym === 'ETH' ? 'Ξ' : '$'}</span>
                {inSym}
              </span>
            )}
          </div>
        </div>

        <div className="bg-hood-panel rounded-2xl border border-hood-line p-4 mb-3">
          <div className="terminal-chip mb-1">you receive ≈</div>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold font-mono">
              {quote.isLoading && amountInWei > 0n ? '…' : outNum !== undefined ? formatQty(outNum, outSym === 'USDC' ? 2 : 4) : '0.00'}
            </span>
            {outSym === asset.ticker ? (
              <StockSelect current={asset} />
            ) : (
              <span className="font-mono font-bold text-sm text-hood-dim">{outSym}</span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between mb-4 text-xs">
          <span className="terminal-chip">max slippage</span>
          <div className="flex gap-1">
            {SLIPPAGES.map((s) => (
              <button key={s} onClick={() => setSlippage(s)}
                className={`px-2 py-1 rounded-full font-mono ${slippage === s ? 'bg-hood-green/15 text-hood-accent border border-hood-green/40' : 'text-hood-dim border border-hood-line'}`}>{s}%</button>
            ))}
          </div>
        </div>

        {amountOut !== undefined && (
          <div className="space-y-1 mb-4 text-xs font-mono text-hood-dim">
            <div className="flex justify-between"><span>min received</span><span>{minOut !== undefined ? formatQty(Number(formatUnits(minOut, outDec)), outSym === 'USDC' ? 2 : 4) : '—'} {outSym}</span></div>
            <div className="flex justify-between"><span>route</span><span>Uniswap v3 · {quote.data?.kind === 'path' ? `via WETH/USDC` : quote.data?.fee ? `${quote.data.fee / 10000}%` : '—'}</span></div>
          </div>
        )}

        {!isConnected ? (
          <div className="text-center font-mono text-sm text-hood-dim py-2">connect a wallet to trade</div>
        ) : noRoute ? (
          <button className="btn-primary w-full" disabled>No Uniswap route for this size</button>
        ) : insufficient ? (
          <button className="btn-primary w-full" disabled>Insufficient {inSym} balance</button>
        ) : (
          <button className="btn-primary w-full" onClick={submit} disabled={busy || amountInWei === 0n || amountOut === undefined}>{label}</button>
        )}

        {err && <div className="mt-3 font-mono text-xs text-hood-red break-all">✗ {(err as Error).message.split('\n')[0].slice(0, 140)}</div>}
      </div>

    </div>
  )
}

export default function Trade() {
  const { symbol } = useParams()
  const asset = symbol ? ONDO_BY_SYMBOL[symbol] : undefined
  const pairs = useV2Pairs()
  const tokenAddress = symbol && isAddress(symbol) ? symbol as Address : undefined
  const tokenMarkets = useTokenMarkets(tokenAddress ? [tokenAddress] : [])
  const pair = tokenAddress ? pairs.data?.find((item) => item.token.toLowerCase() === tokenAddress.toLowerCase()) : undefined
  const market = tokenAddress ? tokenMarkets.data?.[tokenAddress.toLowerCase()] : undefined
  const tokenAsset = pair ? {
    symbol: pair.ticker,
    ticker: pair.ticker,
    name: pair.name,
    kind: 'token' as const,
    sector: 'Crypto',
    token: pair.token,
    decimals: pair.decimals,
    color: '#c93b34',
    logoURI: pair.ticker.toUpperCase() === 'SHIB' ? '/shib.png' : pair.ticker.toUpperCase() === 'SPCXON' ? '/spcxon.png' : market?.imageUrl ?? '',
  } : undefined

  if (asset) return <Panel key={asset.symbol} asset={asset} />
  if (tokenAddress && (pairs.isLoading || tokenMarkets.isLoading)) {
    return <div className="panel mx-auto max-w-xl p-8 text-center font-mono text-sm text-hood-dim">loading swap market…</div>
  }
  if (tokenAsset) return <OtherTokenSwap key={tokenAsset.token} asset={tokenAsset} market={market} />
  if (tokenAddress) {
    return <div className="mx-auto max-w-xl"><Link to="/home" className="terminal-chip mb-4 inline-block hover:text-hood-accent">← all markets</Link><div className="panel p-8 text-center text-sm text-hood-dim">This token is not an approved listed market.</div></div>
  }
  return <TokenPicker />
}
