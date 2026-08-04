import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { formatUnits, maxUint160, parseUnits, type Address, type Hex } from 'viem'
import { useAccount, useBalance, usePublicClient, useReadContracts, useWalletClient } from 'wagmi'
import { erc20Abi } from '../abi/erc20'
import { v2RouterAbi } from '../abi/v2router'
import { permit2Abi, universalRouterAbi } from '../abi/v4posm'
import { PERMIT2, UNIVERSAL_ROUTER, ZERO_HOOK } from '../config/launchV4'
import { USDC, WETH, type OndoAsset } from '../config/ondo'
import type { TokenMarketData } from '../hooks/useTokenMarkets'
import { useToast } from './Toaster'
import { buildEthBuy, buildEthSell, findV3Route, packPath, quoteV3, reverseRoute } from '../lib/ethroute'
import { buildV4Swap, quoteV4ExactIn, type PoolKey } from '../lib/pool'
import { formatQty, formatUsd } from '../lib/format'

type Mode = 'buy' | 'sell'
type Cash = 'USDC' | 'ETH'
type Venue = { kind: 'v2'; router: Address; label: string } | { kind: 'v4'; poolKey: PoolKey; label: string }

const UNISWAP_V2_ROUTER: Address = '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D'
const SHIBASWAP_ROUTER: Address = '0x03f7724180AA6b939894B5Ca4314783B0b36b329'
const SPCXON: Address = '0xc9eef266834730340A55B6CC24621B31BAF55581'
const MAX_EXP = 281474976710655
const EXPLORER = 'https://etherscan.io'
const SLIPPAGES = [0.5, 1, 2, 3]

const permit2AllowanceAbi = [
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'address' }], outputs: [{ type: 'uint160' }, { type: 'uint48' }, { type: 'uint48' }] },
] as const

function venueFor(asset: OndoAsset, market?: TokenMarketData): Venue | null {
  if (asset.token.toLowerCase() === SPCXON.toLowerCase()) {
    return {
      kind: 'v4',
      label: 'Uniswap v4',
      poolKey: {
        currency0: USDC.address,
        currency1: SPCXON,
        fee: 100100,
        tickSpacing: 1001,
        hooks: ZERO_HOOK,
      },
    }
  }
  const dex = market?.dexId?.toLowerCase() ?? ''
  if (dex.includes('shiba')) return { kind: 'v2', router: SHIBASWAP_ROUTER, label: 'ShibaSwap' }
  if ((market?.version ?? '').toLowerCase().includes('v2') || dex.includes('uniswap')) {
    return { kind: 'v2', router: UNISWAP_V2_ROUTER, label: 'Uniswap v2' }
  }
  return null
}

function v2Path(mode: Mode, cash: Cash, token: Address): Address[] {
  if (mode === 'buy') return cash === 'ETH' ? [WETH, token] : [USDC.address, WETH, token]
  return cash === 'ETH' ? [token, WETH] : [token, WETH, USDC.address]
}

export function OtherTokenSwap({ asset, market }: { asset: OndoAsset; market?: TokenMarketData }) {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('buy')
  const [cash, setCash] = useState<Cash>('ETH')
  const [amount, setAmount] = useState('')
  const [slippage, setSlippage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const venue = useMemo(() => venueFor(asset, market), [asset, market])

  const inDecimals = mode === 'buy' ? (cash === 'USDC' ? 6 : 18) : asset.decimals
  const outDecimals = mode === 'buy' ? asset.decimals : cash === 'USDC' ? 6 : 18
  const amountIn = useMemo(() => {
    try { return amount ? parseUnits(amount, inDecimals) : 0n } catch { return 0n }
  }, [amount, inDecimals])

  const wethUsdcRoute = useQuery({
    queryKey: ['other-weth-usdc-route'],
    enabled: venue?.kind === 'v4' && Boolean(publicClient),
    staleTime: 600_000,
    queryFn: () => publicClient ? findV3Route(publicClient, WETH, USDC.address) : null,
  })

  const quote = useQuery({
    queryKey: ['other-token-quote', asset.token, venue?.kind, mode, cash, amountIn.toString()],
    enabled: Boolean(publicClient && venue && amountIn > 0n) && (venue?.kind !== 'v4' || cash === 'USDC' || Boolean(wethUsdcRoute.data)),
    staleTime: 8_000,
    retry: 0,
    queryFn: async () => {
      if (!publicClient || !venue) return null
      if (venue.kind === 'v2') {
        const amounts = await publicClient.readContract({ address: venue.router, abi: v2RouterAbi, functionName: 'getAmountsOut', args: [amountIn, v2Path(mode, cash, asset.token)] }) as bigint[]
        return amounts.at(-1) ?? 0n
      }
      if (cash === 'USDC') {
        const assetIn = mode === 'buy' ? USDC.address : asset.token
        return quoteV4ExactIn(publicClient, asset.token, USDC.address, assetIn, amountIn, venue.poolKey)
      }
      const route = wethUsdcRoute.data
      if (!route) return null
      if (mode === 'buy') {
        const usdcOut = await quoteV3(publicClient, packPath(route.tokens, route.fees), amountIn)
        return quoteV4ExactIn(publicClient, asset.token, USDC.address, USDC.address, (usdcOut * 97n) / 100n, venue.poolKey)
      }
      const usdcOut = await quoteV4ExactIn(publicClient, asset.token, USDC.address, asset.token, amountIn, venue.poolKey)
      const reverse = reverseRoute(route)
      return quoteV3(publicClient, packPath(reverse.tokens, reverse.fees), usdcOut)
    },
  })

  const balances = useReadContracts({
    contracts: address ? [
      { address: USDC.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
      { address: asset.token, abi: erc20Abi, functionName: 'balanceOf', args: [address] },
    ] : [],
    query: { enabled: Boolean(address), refetchInterval: 15_000 },
  })
  const eth = useBalance({ address })
  const usdcBalance = (balances.data?.[0]?.result as bigint | undefined) ?? 0n
  const tokenBalance = (balances.data?.[1]?.result as bigint | undefined) ?? 0n
  const ethBalance = eth.data?.value ?? 0n
  const inputBalance = mode === 'sell' ? tokenBalance : cash === 'USDC' ? usdcBalance : ethBalance
  const insufficient = amountIn > inputBalance
  const amountOut = quote.data ?? undefined
  const minOut = amountOut !== undefined ? amountOut * BigInt(Math.round((100 - slippage) * 100)) / 10000n : undefined
  const inputSymbol = mode === 'buy' ? cash : asset.ticker
  const outputSymbol = mode === 'buy' ? asset.ticker : cash

  async function approvePermit2(token: Address, required: bigint) {
    if (!publicClient || !walletClient || !address) return
    const now = Math.floor(Date.now() / 1000)
    const [erc20Allowance, permitAllowance] = await Promise.all([
      publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [address, PERMIT2] }) as Promise<bigint>,
      publicClient.readContract({ address: PERMIT2, abi: permit2AllowanceAbi, functionName: 'allowance', args: [address, token, UNIVERSAL_ROUTER] }) as Promise<readonly [bigint, number, number]>,
    ])
    if (erc20Allowance < required) {
      const hash = await walletClient.writeContract({ address: token, abi: erc20Abi, functionName: 'approve', args: [PERMIT2, maxUint160] })
      await publicClient.waitForTransactionReceipt({ hash })
    }
    if (permitAllowance[0] < required || permitAllowance[1] <= now) {
      const hash = await walletClient.writeContract({ address: PERMIT2, abi: permit2Abi, functionName: 'approve', args: [token, UNIVERSAL_ROUTER, maxUint160, MAX_EXP] })
      await publicClient.waitForTransactionReceipt({ hash })
    }
  }

  async function submit() {
    if (!address || !walletClient || !publicClient || !venue || amountIn === 0n || minOut === undefined) return
    setBusy(true)
    setError(undefined)
    try {
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1800)
      let hash: Hex
      if (venue.kind === 'v2') {
        const path = v2Path(mode, cash, asset.token)
        if (mode === 'buy' && cash === 'ETH') {
          hash = await walletClient.writeContract({ address: venue.router, abi: v2RouterAbi, functionName: 'swapExactETHForTokensSupportingFeeOnTransferTokens', args: [minOut, path, address, deadline], value: amountIn })
        } else {
          const inputToken = mode === 'buy' ? USDC.address : asset.token
          const allowance = await publicClient.readContract({ address: inputToken, abi: erc20Abi, functionName: 'allowance', args: [address, venue.router] }) as bigint
          if (allowance < amountIn) {
            const approval = await walletClient.writeContract({ address: inputToken, abi: erc20Abi, functionName: 'approve', args: [venue.router, amountIn] })
            await publicClient.waitForTransactionReceipt({ hash: approval })
          }
          hash = mode === 'sell' && cash === 'ETH'
            ? await walletClient.writeContract({ address: venue.router, abi: v2RouterAbi, functionName: 'swapExactTokensForETHSupportingFeeOnTransferTokens', args: [amountIn, minOut, path, address, deadline] })
            : await walletClient.writeContract({ address: venue.router, abi: v2RouterAbi, functionName: 'swapExactTokensForTokensSupportingFeeOnTransferTokens', args: [amountIn, minOut, path, address, deadline] })
        }
      } else {
        if (cash === 'ETH' && mode === 'buy') {
          const route = wethUsdcRoute.data
          if (!route) throw new Error('ETH route is not available')
          const path = packPath(route.tokens, route.fees)
          const usdcOut = await quoteV3(publicClient, path, amountIn)
          const v4In = (usdcOut * 97n) / 100n
          const built = buildEthBuy({ token: asset.token, paired: USDC.address, path, ethIn: amountIn, v4In, minOut, user: address, poolKey: venue.poolKey })
          hash = await walletClient.writeContract({ address: UNIVERSAL_ROUTER, abi: universalRouterAbi, functionName: 'execute', args: [built.commands, built.inputs, deadline], value: amountIn })
        } else {
          const inputToken = mode === 'buy' ? USDC.address : asset.token
          await approvePermit2(inputToken, amountIn)
          const built = cash === 'ETH'
            ? (() => {
                const route = wethUsdcRoute.data
                if (!route) throw new Error('ETH route is not available')
                const reverse = reverseRoute(route)
                return buildEthSell({ token: asset.token, paired: USDC.address, path: packPath(reverse.tokens, reverse.fees), amountIn, minOut, user: address, poolKey: venue.poolKey })
              })()
            : buildV4Swap({ token: asset.token, paired: USDC.address, assetIn: inputToken, assetOut: mode === 'buy' ? asset.token : USDC.address, amountIn, minOut, poolKey: venue.poolKey })
          hash = await walletClient.writeContract({ address: UNIVERSAL_ROUTER, abi: universalRouterAbi, functionName: 'execute', args: [built.commands, built.inputs, deadline] })
        }
      }
      await publicClient.waitForTransactionReceipt({ hash })
      toast.push({ kind: 'success', title: mode === 'buy' ? `Bought ${asset.ticker}` : `Sold ${asset.ticker}`, body: `${amount} ${inputSymbol} → ${outputSymbol}`, link: { href: `${EXPLORER}/tx/${hash}`, label: 'view transaction' } })
      setAmount('')
      balances.refetch()
      eth.refetch()
    } catch (caught) {
      setError((caught as Error).message.split('\n')[0].slice(0, 180))
    } finally {
      setBusy(false)
    }
  }

  const balanceLabel = `${formatQty(Number(formatUnits(inputBalance, inDecimals)), inDecimals === 6 ? 2 : 4)} ${inputSymbol}`
  const noRoute = amountIn > 0n && quote.isFetched && !amountOut

  return (
    <div className="mx-auto max-w-xl">
      <Link to="/home" className="terminal-chip mb-4 inline-flex items-center gap-1.5 hover:text-hood-accent">← all markets</Link>
      <div className="panel mb-4 flex items-center gap-3 p-5">
        {asset.logoURI ? <img src={asset.logoURI} alt="" className="h-11 w-11 rounded-full bg-hood-card object-cover" /> : <div className="flex h-11 w-11 items-center justify-center rounded-full border border-hood-line bg-hood-card font-bold">{asset.ticker.slice(0, 2)}</div>}
        <div className="min-w-0">
          <div className="truncate text-xl font-extrabold">{asset.ticker}</div>
          <div className="truncate text-sm text-hood-dim">{asset.name}</div>
        </div>
        <div className="ml-auto text-right">
          <div className="font-mono text-lg font-bold">{formatUsd(market?.price)}</div>
          <div className="terminal-chip">{venue?.label ?? 'route unavailable'}</div>
        </div>
      </div>

      <div className="panel p-5 shadow-glow">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-full border border-hood-line bg-hood-panel p-1">
          {(['buy', 'sell'] as Mode[]).map((item) => <button key={item} onClick={() => { setMode(item); setAmount('') }} className={`rounded-full py-2 font-mono text-sm font-bold uppercase tracking-wide ${mode === item ? item === 'buy' ? 'bg-up text-white' : 'bg-down text-white' : 'text-hood-dim'}`}>{item}</button>)}
        </div>
        <div className="mb-3 flex items-center justify-between">
          <span className="terminal-chip">{mode === 'buy' ? 'pay with' : 'receive'}</span>
          <div className="flex gap-1 rounded-full border border-hood-line bg-hood-panel p-1">
            {(['ETH', 'USDC'] as Cash[]).map((item) => <button key={item} onClick={() => { setCash(item); setAmount('') }} className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${cash === item ? 'border border-hood-green/40 bg-hood-green/15 text-hood-accent' : 'text-hood-dim'}`}>{item}</button>)}
          </div>
        </div>
        <div className="mb-3 rounded-2xl border border-hood-line bg-hood-panel p-4">
          <div className="mb-2 flex justify-between"><span className="terminal-chip">you {mode === 'buy' ? 'pay' : 'sell'}</span><button className="terminal-chip tnum hover:text-hood-accent" onClick={() => setAmount(formatUnits(inputBalance, inDecimals))}>bal {balanceLabel} · max</button></div>
          <div className="flex items-center gap-3"><input inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => /^\d*\.?\d*$/.test(event.target.value) && setAmount(event.target.value)} className="input-amount" /><span className="shrink-0 rounded-full border border-hood-line px-3 py-1.5 font-mono text-sm font-bold">{inputSymbol}</span></div>
        </div>
        <div className="mb-3 rounded-2xl border border-hood-line bg-hood-panel p-4">
          <div className="terminal-chip mb-1">you receive ≈</div>
          <div className="flex items-center justify-between"><span className="font-mono text-2xl font-bold">{quote.isLoading ? '…' : amountOut !== undefined ? formatQty(Number(formatUnits(amountOut, outDecimals)), outDecimals === 6 ? 2 : 6) : '0.00'}</span><span className="font-mono text-sm font-bold text-hood-dim">{outputSymbol}</span></div>
        </div>
        <div className="mb-4 flex items-center justify-between"><span className="terminal-chip">max slippage</span><div className="flex gap-1">{SLIPPAGES.map((item) => <button key={item} onClick={() => setSlippage(item)} className={`rounded-full border px-2 py-1 font-mono text-xs ${slippage === item ? 'border-hood-green/40 bg-hood-green/15 text-hood-accent' : 'border-hood-line text-hood-dim'}`}>{item}%</button>)}</div></div>
        {amountOut !== undefined && <div className="mb-4 flex justify-between font-mono text-xs text-hood-dim"><span>route</span><span>{venue?.label} · {cash === 'ETH' && venue?.kind === 'v4' ? 'via USDC' : cash}</span></div>}
        {!isConnected ? <div className="py-2 text-center font-mono text-sm text-hood-dim">connect a wallet to trade</div> : !venue || noRoute ? <button className="btn-primary w-full" disabled>No route for this market</button> : insufficient ? <button className="btn-primary w-full" disabled>Insufficient {inputSymbol} balance</button> : <button className="btn-primary w-full" onClick={submit} disabled={busy || amountIn === 0n || amountOut === undefined}>{busy ? 'Confirming…' : `${mode === 'buy' ? 'Buy' : 'Sell'} ${asset.ticker}`}</button>}
        {error && <div className="mt-3 break-all font-mono text-xs text-hood-red">✕ {error}</div>}
      </div>
    </div>
  )
}
