import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { formatUnits, maxUint160, parseUnits, type Address, type Hex } from 'viem'
import { useAccount, useBalance, usePublicClient, useReadContracts, useWalletClient } from 'wagmi'
import { erc20Abi } from '../abi/erc20'
import { universalRouterAbi, permit2Abi } from '../abi/v4posm'
import { UNIVERSAL_ROUTER, PERMIT2 } from '../config/launchV4'
import { WETH } from '../config/ondo'
import { useLaunches, type Launch } from '../hooks/useLaunches'
import { useLaunchMarkets } from '../hooks/useLaunchMarkets'
import { useLaunchPrices } from '../hooks/useLaunchPrices'
import { useEthPrice } from '../hooks/useEthPrice'
import { useTokenMarket } from '../hooks/useTokenMarket'
import { useTokenTxns } from '../hooks/useTokenTxns'
import { usePoolChart } from '../hooks/usePoolChart'
import { TokenActivity } from '../components/TokenActivity'
import { PriceChart } from '../components/PriceChart'
import { quoteV4ExactIn, buildV4Swap } from '../lib/pool'
import { findV3Route, quoteV3, packPath, buildEthBuy, buildEthSell, reverseRoute } from '../lib/ethroute'
import { formatUsd, formatQty, shortAddr } from '../lib/format'
import { useToast } from '../components/Toaster'

const EXPLORER = 'https://etherscan.io'
const SLIPPAGES = [1, 2, 5, 10]
const MAX_EXP = 281474976710655 // uint48 max

const permit2AllowanceAbi = [
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'address' }], outputs: [{ type: 'uint160' }, { type: 'uint48' }, { type: 'uint48' }] },
] as const

const rewardsAbi = [
  { type: 'function', name: 'holdersShare', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'withdrawableRewardOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'claimReward', stateMutability: 'nonpayable', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'feeManager', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'holderCount', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
] as const

// Both factories expose their own action; we target the token's own feeManager so it works per-token.
const factoryActionAbi = [
  { type: 'function', name: 'claimFees', stateMutability: 'nonpayable', inputs: [{ type: 'address' }], outputs: [] },
  { type: 'function', name: 'harvest', stateMutability: 'nonpayable', inputs: [{ type: 'address' }], outputs: [] },
] as const

function ago(s: number) {
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  if (s < 2_592_000) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
  if (s < 31_536_000) return `${Math.floor(s / 2_592_000)}mo ${Math.floor((s % 2_592_000) / 86400)}d`
  return `${Math.floor(s / 31_536_000)}y ${Math.floor((s % 31_536_000) / 2_592_000)}mo`
}

export default function Token() {
  const { address } = useParams()
  const launches = useLaunches()
  const launch = launches.data?.find((l) => l.address.toLowerCase() === address?.toLowerCase())

  if (!launch) {
    return (
      <div className="max-w-xl mx-auto">
        <Link to="/home" className="terminal-chip hover:text-hood-accent mb-4 inline-block">← markets</Link>
        <div className="panel p-8 text-center text-hood-dim text-sm">
          {launches.isLoading ? 'loading token…' : 'token not found among unistreet launches.'}
        </div>
      </div>
    )
  }
  return <TokenView key={launch.address} launch={launch} />
}

function TokenView({ launch }: { launch: Launch }) {
  const { address: user, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const toast = useToast()

  const launchArr = useMemo(() => [launch], [launch])
  const markets = useLaunchMarkets(launchArr)
  const mkt = markets[launch.address.toLowerCase()]
  const prices = useLaunchPrices(launchArr)
  const price = prices[launch.address.toLowerCase()]
  const ethUsd = useEthPrice().data
  const pairedDec = mkt?.pairedDecimals ?? 18
  const chart = usePoolChart(launch.address, launch.pairedStock, pairedDec, mkt?.pairedUsd)
  const market = useTokenMarket(launch.address, launch.pairedStock, pairedDec, mkt?.pairedUsd, price?.priceUsd ?? mkt?.priceUsd)
  const txnsQ = useTokenTxns(launch.address, launch.pairedStock, pairedDec, mkt?.pairedUsd, price?.priceUsd ?? mkt?.priceUsd)
  const allTxns = useMemo(() => txnsQ.data?.pages.flatMap((p) => p.txns) ?? [], [txnsQ.data])

  const rewards = useReadContracts({
    contracts: [
      { address: launch.address, abi: rewardsAbi, functionName: 'holdersShare' },
      { address: launch.address, abi: rewardsAbi, functionName: 'withdrawableRewardOf', args: [(user ?? '0x0000000000000000000000000000000000000000') as Address] },
      { address: launch.address, abi: rewardsAbi, functionName: 'feeManager' },
      { address: launch.address, abi: rewardsAbi, functionName: 'holderCount' }, // auto tokens only (legacy reverts)
    ],
    query: { refetchInterval: 30_000 },
  })
  const holdersShare = rewards.data?.[0]?.result as boolean | undefined
  const claimable = (rewards.data?.[1]?.result as bigint | undefined) ?? 0n
  const feeManager = rewards.data?.[2]?.result as Address | undefined
  const isAuto = rewards.data?.[3]?.status === 'success' // has holderCount() => push-distribute token

  const [mode, setMode] = useState<'buy' | 'sell'>('buy')
  const [payWith, setPayWith] = useState<'paired' | 'eth'>('eth')
  const [amount, setAmount] = useState('')
  const [slippage, setSlippage] = useState(5)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string>()
  const [claimingWhat, setClaimingWhat] = useState<string>()
  const [rewardErr, setRewardErr] = useState<string>()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const paired = launch.pairedStock
  const pairedTicker = mkt?.pairedTicker ?? '?'
  const pairedIsWeth = paired.toLowerCase() === WETH.toLowerCase()
  const buyingWithEth = mode === 'buy' && payWith === 'eth' && !pairedIsWeth
  const sellingToEth = mode === 'sell' && payWith === 'eth' && !pairedIsWeth
  const usesEthRoute = buyingWithEth || sellingToEth
  const assetIn = mode === 'sell' ? launch.address : buyingWithEth ? WETH : paired
  const assetOut = mode === 'buy' ? launch.address : sellingToEth ? WETH : paired
  const decIn = mode === 'sell' ? 18 : buyingWithEth ? 18 : pairedDec
  const decOut = mode === 'buy' ? 18 : sellingToEth ? 18 : pairedDec
  const payTicker = mode === 'sell' ? launch.symbol : buyingWithEth ? 'ETH' : pairedTicker
  const receiveTicker = mode === 'buy' ? launch.symbol : sellingToEth ? 'ETH' : pairedTicker

  // Route WETH <-> paired probed once and cached (parallel tier probe), reused by the quote AND the
  // swap so neither re-derives it and re-quotes on amount change skip route discovery entirely.
  const wethRouteQ = useQuery({
    queryKey: ['weth-route', paired],
    enabled: Boolean(publicClient) && !pairedIsWeth,
    staleTime: 600_000,
    queryFn: async () => (publicClient ? findV3Route(publicClient, WETH, paired) : null),
  })
  const wethRoute = wethRouteQ.data ?? null

  const bals = useReadContracts({
    contracts: user
      ? [
          { address: launch.address, abi: erc20Abi, functionName: 'balanceOf', args: [user] },
          { address: paired, abi: erc20Abi, functionName: 'balanceOf', args: [user] },
        ]
      : [],
    query: { enabled: Boolean(user), refetchInterval: 20_000 },
  })
  const ethBalance = useBalance({ address: user })
  const tokBal = (bals.data?.[0]?.result as bigint | undefined) ?? 0n
  const pairedBal = (bals.data?.[1]?.result as bigint | undefined) ?? 0n
  const ethBal = ethBalance.data?.value ?? 0n
  const balIn = mode === 'sell' ? tokBal : buyingWithEth ? ethBal : pairedBal

  const amountInHuman = Number(amount || '0')
  // Accurate quote via the on-chain V4 Quoter (real simulation — correct for one-sided pools where
  // a single-tick estimate reads 0). ETH buys quote the v3 (ETH->paired) leg then the v4 leg.
  const quoteQuery = useQuery({
    queryKey: ['token-quote', launch.address, paired, mode, payWith, amount, usesEthRoute ? String(Boolean(wethRoute)) : ''],
    enabled: Boolean(publicClient && amountInHuman > 0) && (!usesEthRoute || Boolean(wethRoute)),
    staleTime: 8_000,
    retry: 0,
    queryFn: async (): Promise<number> => {
      if (!publicClient) return 0
      try {
        if (mode === 'sell') {
          const pairedOut = await quoteV4ExactIn(publicClient, launch.address, paired, launch.address, parseUnits(amount, 18))
          if (!sellingToEth) return Number(formatUnits(pairedOut, pairedDec))
          if (!wethRoute) return 0
          const sellPath = packPath(reverseRoute(wethRoute).tokens, reverseRoute(wethRoute).fees)
          const wethOut = await quoteV3(publicClient, sellPath, pairedOut)
          return Number(formatUnits(wethOut, 18))
        }
        if (buyingWithEth) {
          const ethIn = parseUnits(amount, 18)
          let v4In: bigint
          if (pairedIsWeth) v4In = ethIn
          else {
            if (!wethRoute) return 0
            const v3Out = await quoteV3(publicClient, packPath(wethRoute.tokens, wethRoute.fees), ethIn)
            v4In = (v3Out * 97n) / 100n
          }
          const out = await quoteV4ExactIn(publicClient, launch.address, paired, paired, v4In)
          return Number(formatUnits(out, 18))
        }
        const out = await quoteV4ExactIn(publicClient, launch.address, paired, paired, parseUnits(amount, pairedDec))
        return Number(formatUnits(out, 18))
      } catch {
        return 0
      }
    },
  })
  const outHuman = quoteQuery.data ?? 0

  const change = price?.change24h ?? chart.data?.change24h
  const priceUsd = price?.priceUsd ?? mkt?.priceUsd
  const fdv = price?.fdv ?? mkt?.fdv
  const poolCreatedAt = market.data?.poolCreatedAt ?? launch.createdAt

  async function doSwap() {
    if (!walletClient || !publicClient || !user || !(amountInHuman > 0)) return
    setBusy(true)
    setErr(undefined)
    try {
      const now = Math.floor(Date.now() / 1000)

      if (buyingWithEth) {
        const ethIn = parseUnits(amount, 18)
        if (ethIn > balIn) throw new Error('insufficient ETH')
        let path: Hex | undefined
        let v4In: bigint
        if (pairedIsWeth) {
          v4In = ethIn
        } else {
          if (!wethRoute) throw new Error(`no ETH → ${pairedTicker} route — pay with ${pairedTicker}`)
          path = packPath(wethRoute.tokens, wethRoute.fees)
          const v3Out = await quoteV3(publicClient, path, ethIn)
          v4In = (v3Out * 97n) / 100n
        }
        const minOut = outHuman > 0 ? parseUnits((outHuman * (1 - slippage / 100)).toFixed(18), 18) : 0n
        const { commands, inputs } = buildEthBuy({ token: launch.address, paired, path, ethIn, v4In, minOut, user })
        const hash = await walletClient.writeContract({ address: UNIVERSAL_ROUTER, abi: universalRouterAbi, functionName: 'execute', args: [commands, inputs, BigInt(now + 1800)], value: ethIn })
        await publicClient.waitForTransactionReceipt({ hash })
        toast.push({ kind: 'success', title: `Bought ${launch.symbol}`, body: `${amount} ETH → ${launch.symbol}`, link: { href: `${EXPLORER}/tx/${hash}`, label: 'view transaction' } })
      } else {
        const amtIn = parseUnits(amount, decIn)
        if (amtIn > balIn) throw new Error(`insufficient ${payTicker}`)
        if (sellingToEth && !wethRoute) throw new Error(`no ${pairedTicker} → ETH route — receive ${pairedTicker}`)
        const minOut = outHuman > 0 ? parseUnits((outHuman * (1 - slippage / 100)).toFixed(decOut), decOut) : 0n

        // Both allowance reads up front, in parallel, so the wallet prompt appears a round-trip sooner.
        const [erc20Allow, p2] = await Promise.all([
          publicClient.readContract({ address: assetIn as Address, abi: erc20Abi, functionName: 'allowance', args: [user, PERMIT2] }) as Promise<bigint>,
          publicClient.readContract({ address: PERMIT2, abi: permit2AllowanceAbi, functionName: 'allowance', args: [user, assetIn as Address, UNIVERSAL_ROUTER] }) as Promise<readonly [bigint, number, number]>,
        ])
        if (erc20Allow < amtIn) {
          const h = await walletClient.writeContract({ address: assetIn as Address, abi: erc20Abi, functionName: 'approve', args: [PERMIT2, maxUint160] })
          await publicClient.waitForTransactionReceipt({ hash: h })
        }
        if (p2[0] < amtIn || p2[1] <= now) {
          const h = await walletClient.writeContract({ address: PERMIT2, abi: permit2Abi, functionName: 'approve', args: [assetIn as Address, UNIVERSAL_ROUTER, maxUint160, MAX_EXP] })
          await publicClient.waitForTransactionReceipt({ hash: h })
        }
        const { commands, inputs } = sellingToEth
          ? buildEthSell({ token: launch.address, paired, path: packPath(reverseRoute(wethRoute!).tokens, reverseRoute(wethRoute!).fees), amountIn: amtIn, minOut, user })
          : buildV4Swap({ token: launch.address, paired, assetIn: assetIn as Address, assetOut: assetOut as Address, amountIn: amtIn, minOut })
        const hash = await walletClient.writeContract({ address: UNIVERSAL_ROUTER, abi: universalRouterAbi, functionName: 'execute', args: [commands as Hex, inputs as Hex[], BigInt(now + 1800)] })
        await publicClient.waitForTransactionReceipt({ hash })
        toast.push({
          kind: 'success',
          title: mode === 'buy' ? `Bought ${launch.symbol}` : `Sold ${launch.symbol}`,
          body: mode === 'buy' ? `${amount} ${pairedTicker} → ${launch.symbol}` : `${amount} ${launch.symbol} → ${receiveTicker}`,
          link: { href: `${EXPLORER}/tx/${hash}`, label: 'view transaction' },
        })
      }
      setAmount('')
      bals.refetch()
      market.refetch()
      ethBalance.refetch()
    } catch (e) {
      setErr((e as Error).message.split('\n')[0].slice(0, 160))
    } finally {
      setBusy(false)
    }
  }

  async function collectOrDistribute() {
    if (!walletClient || !publicClient || !feeManager) return
    setClaimingWhat('collect')
    setRewardErr(undefined)
    try {
      const hash = await walletClient.writeContract({ address: feeManager, abi: factoryActionAbi, functionName: isAuto ? 'harvest' : 'claimFees', args: [launch.address] })
      await publicClient.waitForTransactionReceipt({ hash })
      toast.push({
        kind: 'success',
        title: holdersShare ? 'Distributed to holders' : 'Dev rewards claimed',
        body: !holdersShare ? `${pairedTicker} sent to the dev` : isAuto ? `${pairedTicker} sent to every holder` : `${pairedTicker} credited to all holders`,
        link: { href: `${EXPLORER}/tx/${hash}`, label: 'view transaction' },
      })
      rewards.refetch(); market.refetch(); bals.refetch()
    } catch (e) {
      setRewardErr((e as Error).message.split('\n')[0].slice(0, 140))
    } finally {
      setClaimingWhat(undefined)
    }
  }

  async function claimReward() {
    if (!walletClient || !publicClient) return
    setClaimingWhat('claim')
    setRewardErr(undefined)
    try {
      const hash = await walletClient.writeContract({ address: launch.address, abi: rewardsAbi, functionName: 'claimReward' })
      await publicClient.waitForTransactionReceipt({ hash })
      toast.push({
        kind: 'success',
        title: `Claimed ${pairedTicker}`,
        body: `${formatQty(Number(formatUnits(claimable, pairedDec)), 6)} ${pairedTicker} → your wallet`,
        link: { href: `${EXPLORER}/tx/${hash}`, label: 'view transaction' },
      })
      rewards.refetch()
    } catch (e) {
      setRewardErr((e as Error).message.split('\n')[0].slice(0, 140))
    } finally {
      setClaimingWhat(undefined)
    }
  }

  let insufficient = false
  try { insufficient = amountInHuman > 0 && parseUnits(amount || '0', decIn) > balIn } catch { /* mid-typing */ }
  const field = 'w-full bg-transparent text-2xl font-bold font-mono outline-none placeholder:text-hood-faint'

  return (
    <div className="max-w-6xl mx-auto">
      <Link to="/home" className="terminal-chip hover:text-hood-accent mb-3 inline-block">← MARKETS</Link>

      {/* header */}
      <section className="panel mb-3 overflow-hidden shadow-[0_18px_60px_rgba(0,0,0,0.12)]">
        <div className="p-4 sm:p-5">
          <div className="flex items-start gap-3 sm:gap-4">
          {launch.image ? (
            <img src={launch.image} alt="" className="h-11 w-11 shrink-0 rounded-xl bg-hood-card object-cover sm:h-14 sm:w-14 sm:rounded-2xl" />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hood-line bg-hood-card font-bold text-hood-dim sm:h-14 sm:w-14 sm:rounded-2xl">{(launch.symbol || '?').slice(0, 3)}</div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="min-w-0 font-display text-xl font-bold leading-tight sm:text-2xl">{launch.name}</h1>
              <span className="rounded-md border border-hood-line bg-hood-panel px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-hood-dim">{launch.symbol}</span>
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-hood-faint">{launch.symbol}/{pairedTicker} · UNISWAP V4 · 1%</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button className="rounded-full border border-hood-line px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-hood-dim hover:border-hood-green hover:text-hood-accent" onClick={() => navigator.clipboard?.writeText(launch.address)}>{shortAddr(launch.address)} ⧉</button>
              {launch.website && <a href={launch.website} target="_blank" rel="noreferrer" className="rounded-full border border-hood-line px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-hood-dim hover:border-hood-green hover:text-hood-accent">WEBSITE ↗</a>}
              {launch.twitter && <a href={launch.twitter} target="_blank" rel="noreferrer" className="rounded-full border border-hood-line px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-hood-dim hover:border-hood-green hover:text-hood-accent">X ↗</a>}
              <a href={`${EXPLORER}/token/${launch.address}`} target="_blank" rel="noreferrer" className="rounded-full border border-hood-line px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-hood-dim hover:border-hood-green hover:text-hood-accent">ETHERSCAN ↗</a>
            </div>
          </div>
          <div className="hidden shrink-0 text-right sm:block">
            <div className="terminal-chip mb-1">LIVE PRICE</div>
            <div className="font-mono text-2xl font-bold">{priceUsd !== undefined ? formatUsd(priceUsd) : '—'}</div>
            {change !== undefined && <div className={`font-mono text-xs font-semibold ${change >= 0 ? 'text-up' : 'text-down'}`}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(2)}% · 24H</div>}
          </div>
        </div>

          <div className="mt-5 flex items-end justify-between sm:hidden">
            <div>
              <div className="terminal-chip mb-1">LIVE PRICE</div>
              <div className="font-mono text-3xl font-bold tracking-tight">{priceUsd !== undefined ? formatUsd(priceUsd) : '—'}</div>
            </div>
            {change !== undefined && <div className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${change >= 0 ? 'border-up/30 bg-up/10 text-up' : 'border-down/30 bg-down/10 text-down'}`}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(2)}% · 24H</div>}
          </div>
          <div className="mt-4 border-t border-hood-line/60 pt-3">
            <p className="text-sm leading-relaxed text-hood-dim">
              {launch.description || `${launch.symbol} is paired with ${pairedTicker} on Uniswap v4.`}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 border-t border-hood-line bg-hood-panel/40 font-mono">
          <Stat label="FDV" value={fdv !== undefined ? formatUsd(fdv, { compact: true }) : '—'} />
          <Stat label={`PRICE IN ${pairedTicker}`} value={mkt?.priceInPaired !== undefined ? formatQty(mkt.priceInPaired, 6) : '—'} />
          <Stat label="HOLDERS" value={market.data ? String(market.data.holderCount) : '…'} />
        </div>
      </section>

      <nav className="sticky top-16 z-30 mb-3 grid grid-cols-3 rounded-xl border border-hood-line bg-hood-bg/95 p-1 shadow-[0_10px_30px_rgba(0,0,0,0.28)] backdrop-blur-md sm:hidden">
        <a href="#chart" className="rounded-lg px-2 py-2 text-center font-mono text-[10px] font-bold tracking-wider text-hood-dim hover:bg-hood-green/10 hover:text-hood-accent">CHART</a>
        <a href="#trade" className="rounded-lg px-2 py-2 text-center font-mono text-[10px] font-bold tracking-wider text-hood-dim hover:bg-hood-green/10 hover:text-hood-accent">TRADE</a>
        <a href="#activity" className="rounded-lg px-2 py-2 text-center font-mono text-[10px] font-bold tracking-wider text-hood-dim hover:bg-hood-green/10 hover:text-hood-accent">ACTIVITY</a>
      </nav>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          {/* chart */}
          <div id="chart" className="panel scroll-mt-28 p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="terminal-chip">PRICE CHART</div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-hood-faint">{launch.symbol}/{pairedTicker} · ONCHAIN</div>
            </div>
            <PriceChart series={chart.data?.series ?? []} fallbackPriceUsd={priceUsd} label={launch.symbol} totalSupply={chart.data?.totalSupply} />
          </div>

          <div id="activity" className="scroll-mt-28">
            <TokenActivity
              data={market.data}
              isLoading={market.isLoading}
              isError={market.isError}
              now={now}
              symbol={launch.symbol}
              txnRows={allTxns}
              hasMore={Boolean(txnsQ.hasNextPage)}
              loadMore={txnsQ.fetchNextPage}
              loadingMore={txnsQ.isFetchingNextPage}
              txnsLoading={txnsQ.isLoading}
            />
          </div>
        </div>

        {/* swap */}
        <div id="trade" className="scroll-mt-28 lg:sticky lg:top-24 lg:col-start-3 lg:row-start-1 lg:self-start">
          <div className="panel p-4 shadow-glow sm:p-5">
            <div className="grid grid-cols-2 gap-1 bg-hood-panel border border-hood-line rounded-full p-1 mb-3">
              {(['buy', 'sell'] as const).map((m) => (
                <button key={m} onClick={() => { setMode(m); setAmount(''); setErr(undefined) }}
                  className={`py-2 rounded-full font-bold text-sm uppercase tracking-wide font-mono transition-all ${mode === m ? (m === 'buy' ? 'bg-up text-white' : 'bg-down text-white') : 'text-hood-dim hover:text-hood-ink'}`}>{m.toUpperCase()}</button>
              ))}
            </div>

            {!pairedIsWeth && (
              <div className="flex items-center justify-between mb-3">
                <span className="terminal-chip">{mode === 'buy' ? 'PAY WITH' : 'RECEIVE'}</span>
                <div className="flex gap-1 bg-hood-panel border border-hood-line rounded-full p-1">
                  {(['eth', 'paired'] as const).map((p) => (
                    <button key={p} onClick={() => { setPayWith(p); setAmount('') }}
                      className={`px-3 py-1 rounded-full text-xs font-mono font-bold ${payWith === p ? 'bg-hood-green/15 text-hood-accent border border-hood-green/40' : 'text-hood-dim'}`}>{p === 'eth' ? 'ETH' : pairedTicker}</button>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-hood-panel rounded-2xl border border-hood-line p-4 mb-2">
              <div className="flex justify-between mb-1">
                <span className="terminal-chip">YOU {mode === 'buy' ? 'PAY' : 'SELL'}</span>
                <button className="terminal-chip hover:text-hood-accent tnum" onClick={() => setAmount(formatUnits(balIn, decIn))}>BAL {formatQty(Number(formatUnits(balIn, decIn)), 4)} · MAX</button>
              </div>
              <div className="flex items-center gap-2">
                <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAmount(e.target.value)} className={field} />
                <span className="font-mono font-bold text-sm border border-hood-line rounded-full px-3 py-1.5 shrink-0">{payTicker}</span>
              </div>
            </div>

            <div className="bg-hood-panel rounded-2xl border border-hood-line p-4 mb-3">
              <div className="terminal-chip mb-1">YOU RECEIVE ≈</div>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-bold font-mono">{quoteQuery.isFetching ? '…' : outHuman > 0 ? formatQty(outHuman, mode === 'buy' ? 2 : 6) : '—'}</span>
                <span className="font-mono font-bold text-sm text-hood-dim">{receiveTicker}</span>
              </div>
            </div>

            <div className="flex items-center justify-between mb-4 text-xs">
              <span className="terminal-chip">MAX SLIPPAGE</span>
              <div className="flex gap-1">
                {SLIPPAGES.map((s) => (
                  <button key={s} onClick={() => setSlippage(s)} className={`px-2 py-1 rounded-full font-mono ${slippage === s ? 'bg-hood-green/15 text-hood-accent border border-hood-green/40' : 'text-hood-dim border border-hood-line'}`}>{s}%</button>
                ))}
              </div>
            </div>

            {!isConnected ? (
              <div className="text-center terminal-chip py-2">CONNECT A WALLET TO TRADE</div>
            ) : insufficient ? (
              <button className="btn-primary w-full" disabled>INSUFFICIENT {payTicker}</button>
            ) : (
              <button className="btn-primary w-full" onClick={doSwap} disabled={busy || !(amountInHuman > 0)}>
                {busy ? 'SWAPPING… CONFIRM IN WALLET' : mode === 'buy' ? `BUY ${launch.symbol}` : `SELL ${launch.symbol}`}
              </button>
            )}
            {err && <div className="mt-3 font-mono text-xs text-hood-red break-all">✗ {err}</div>}
          </div>

          <div className="panel mt-4 overflow-hidden">
            <div className="border-b border-hood-line bg-hood-panel/60 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold leading-tight text-hood-ink">Token Info</h2>
                <div className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-hood-faint">
                  <span className="h-1.5 w-1.5 rounded-full bg-up" /> LIVE
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-hood-dim">{launch.description || 'No additional description has been provided for this token.'}</p>
            </div>
            <div className="space-y-2 px-4 py-4">
              {!isAuto && holdersShare === true && (
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-hood-line/60 pb-4">
                  <button
                    className="min-h-12 rounded-xl border border-hood-line bg-hood-panel px-3 py-2 text-left transition-all hover:border-hood-green hover:bg-hood-green/5 disabled:pointer-events-none disabled:opacity-35"
                    disabled={claimingWhat === 'collect' || !walletClient || !feeManager}
                    onClick={collectOrDistribute}
                  >
                    <span className="block font-mono text-[8px] uppercase tracking-[0.18em] text-hood-faint">STEP 1</span>
                    <span className="mt-0.5 block text-xs font-bold text-hood-ink">{claimingWhat === 'collect' ? 'COLLECTING…' : 'COLLECT'}</span>
                  </button>
                  <div className="flex h-7 w-7 items-center justify-center rounded-full border border-hood-green/40 bg-hood-green/10 font-mono text-xs text-hood-accent" aria-hidden>→</div>
                  <button
                    className="min-h-12 rounded-xl bg-gradient-to-br from-hood-green to-hood-greenDeep px-3 py-2 text-left text-hood-cream shadow-glowSm transition-all hover:from-hood-greenBright hover:to-hood-green disabled:pointer-events-none disabled:opacity-35"
                    disabled={claimingWhat === 'claim' || claimable === 0n || !walletClient}
                    onClick={claimReward}
                  >
                    <span className="block font-mono text-[8px] uppercase tracking-[0.18em] opacity-70">STEP 2</span>
                    <span className="mt-0.5 block text-xs font-bold">{claimingWhat === 'claim' ? 'CLAIMING…' : 'CLAIM'}</span>
                  </button>
                </div>
              )}
              {rewardErr && <div className="break-all font-mono text-xs text-hood-red">✗ {rewardErr}</div>}
              <TokenInfoRow label="24H VOLUME" value={price?.volume24h !== undefined ? formatUsd(price.volume24h, { compact: true }) : '—'} />
              <TokenInfoRow label="LIQUIDITY" value={price?.liquidityUsd !== undefined ? formatUsd(price.liquidityUsd, { compact: true }) : '—'} />
              <TokenInfoRow label="FDV" value={fdv !== undefined ? formatUsd(fdv, { compact: true }) : '—'} />
              <TokenInfoRow label="HOLDERS" value={market.data ? String(market.data.holderCount) : '…'} />
              <TokenInfoRow
                label="24H CHANGE"
                value={change !== undefined ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}%` : '—'}
                valueClass={change !== undefined ? (change >= 0 ? 'text-up' : 'text-down') : undefined}
              />
              <TokenInfoRow label="TOTAL SUPPLY" value={market.data?.totalSupply ? formatQty(Number(formatUnits(market.data.totalSupply, 18)), 0) : '—'} />
              <TokenInfoRow label="REWARDS" value={holdersShare === undefined ? '…' : holdersShare ? (isAuto ? 'AUTO DISTRIBUTE' : 'COLLECT → CLAIM') : 'DEV CLAIM'} />
              <TokenInfoRow label="POOL AGE" value={poolCreatedAt ? ago(Math.max(0, Math.floor(now / 1000) - poolCreatedAt)) : market.isLoading ? '…' : '—'} />
              <div className="flex items-start justify-between gap-4 font-mono text-[10px]">
                <span className="shrink-0 uppercase tracking-wider text-hood-faint">CREATOR</span>
                {launch.creator ? (
                  <a href={`${EXPLORER}/address/${launch.creator}`} target="_blank" rel="noreferrer" className="min-w-0 truncate text-right font-bold text-hood-ink hover:text-hood-accent">{shortAddr(launch.creator)}</a>
                ) : <span className="font-bold text-hood-faint">—</span>}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-hood-line/60 pt-2">
                <span className="font-mono text-[9px] uppercase tracking-wider text-hood-faint">CONTRACT</span>
                <button onClick={() => navigator.clipboard?.writeText(launch.address)} className="font-mono text-[10px] text-hood-ink hover:text-hood-accent">{shortAddr(launch.address)} ⧉</button>
              </div>
            </div>
            {(isAuto || holdersShare !== true) && (
              <button
                className="w-full border-t border-hood-green/40 bg-gradient-to-r from-hood-greenDeep via-hood-green to-hood-greenDeep px-4 py-4 text-center text-hood-cream shadow-[0_-10px_30px_rgba(181,47,43,0.12)] transition-all hover:from-hood-green hover:via-hood-greenBright hover:to-hood-green disabled:pointer-events-none disabled:opacity-35"
                disabled={claimingWhat === 'collect' || !walletClient || !feeManager || holdersShare === undefined}
                onClick={collectOrDistribute}
              >
                <span className="block font-mono text-[8px] uppercase tracking-[0.22em] opacity-70">{holdersShare === undefined ? 'REWARDS' : holdersShare ? 'HOLDER REWARDS' : 'DEV REWARDS'}</span>
                <span className="mt-1 block text-sm font-bold tracking-wide">
                  {holdersShare === undefined ? '…' : claimingWhat === 'collect' ? (holdersShare ? 'DISTRIBUTING…' : 'CLAIMING…') : holdersShare ? 'DISTRIBUTE' : 'CLAIM'}
                </span>
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border-r border-hood-line px-3 py-3 last:border-r-0 sm:px-5 sm:py-4">
      <div className="truncate font-mono text-[8px] uppercase tracking-wider text-hood-faint sm:text-[10px]">{label}</div>
      <div className="mt-1 truncate text-xs font-bold text-hood-ink sm:text-sm">{value}</div>
    </div>
  )
}

function TokenInfoRow({ label, value, valueClass = 'text-hood-ink' }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 font-mono text-[10px]">
      <span className="shrink-0 uppercase tracking-wider text-hood-faint">{label}</span>
      <span className={`min-w-0 break-words text-right font-bold tnum ${valueClass}`}>{value}</span>
    </div>
  )
}
