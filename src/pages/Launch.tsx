import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { parseUnits, zeroAddress, type Address, type Hex } from 'viem'
import { useAccount, usePublicClient, useWalletClient } from 'wagmi'
import { compressImage } from '../lib/upload'
import { erc20Abi } from '../abi/erc20'
import { planSeed, buildPreRoute, previewLaunch } from '../lib/v4launch'
import { DEFAULT_FEE, DEFAULT_TICK_SPACING } from '../config/launchV4'
import { getFactoryAddress, getV2FactoryAddress, launchpadV2Abi } from '../config/launchpad'
import { PAIR_ASSETS, PAIR_BY_KEY, USDC, type PairAsset } from '../config/ondo'
import { V3_FACTORY, V3_FEE_TIERS } from '../config/uniswapEth'
import { useV2Pairs } from '../hooks/useV2Pairs'
import { useTokenPrices } from '../hooks/useTokenPrices'
import { useDexPrices } from '../hooks/useDexPrices'
import { useEthPrice } from '../hooks/useEthPrice'
import type { Launch as LaunchRecord } from '../hooks/useLaunches'
import { formatUsd, formatQty } from '../lib/format'

const MARKET_CAPS = [3500, 5000, 10000, 15000, 25000]

const v3FactoryAbi = [
  { type: 'function', name: 'getPool', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'uint24' }], outputs: [{ type: 'address' }] },
] as const

const v3PoolAbi = [
  { type: 'function', name: 'liquidity', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint128' }] },
] as const

export default function Launch() {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  const prices = useDexPrices()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [supply, setSupply] = useState('1000000')
  const [pair, setPair] = useState('ETH')
  const [marketCap, setMarketCap] = useState(5000)
  const [payWith, setPayWith] = useState('ETH')
  const [rewardMode, setRewardMode] = useState<'dev' | 'holders'>('holders')
  const [devBuy, setDevBuy] = useState('')
  const [antiSnipe, setAntiSnipe] = useState<{ amount: string; addr: string }[]>([])
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')
  const [website, setWebsite] = useState('')
  const [twitter, setTwitter] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [imageData, setImageData] = useState('')
  const [imageBytes, setImageBytes] = useState(0)
  const [imageErr, setImageErr] = useState<string>()

  const [state, setState] = useState<'idle' | 'launching' | 'error'>('idle')
  const [error, setError] = useState<string>()
  const pending = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const ipfsToHttp = (u: string) => (u.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${u.slice(7)}` : u)

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setImage('')
    setImageErr(undefined)
    setImageData('')
    setImageBytes(0)
    try {
      const { dataUri, bytes } = await compressImage(file)
      setImageData(dataUri)
      setImagePreview(dataUri)
      setImageBytes(bytes)
    } catch (err) {
      setImageErr((err as Error).message)
      setImageFile(null)
      setImagePreview('')
    }
  }

  const ethPrice = useEthPrice().data
  // Ondo stocks (+ ETH/USDC) always launch through the proven auto-distribute factory — untouched.
  // Only what the admin ADDED to the V2 registry (WBTC/DOGE/SHIB/PEPE…) launches through the V2 factory.
  const KNOWN_ADDRS = useMemo(() => new Set(PAIR_ASSETS.map((p) => p.token.toLowerCase())), [])
  const pairsQ = useV2Pairs()
  const registryExtra = useMemo(() => (pairsQ.data ?? []).filter((p) => !KNOWN_ADDRS.has(p.token.toLowerCase())), [pairsQ.data, KNOWN_ADDRS])
  const allPairs = useMemo(() => [...PAIR_ASSETS, ...registryExtra], [registryExtra])
  const pairByKey = useMemo(() => Object.fromEntries(allPairs.map((p) => [p.key, p])), [allPairs])
  const pairAsset: PairAsset = pairByKey[pair] ?? PAIR_BY_KEY['ETH']
  const pairPrices = useTokenPrices(registryExtra.map((p) => p.token))

  // Preselect the pair from ?pair=<address> (from the Listed Markets "TOKEN" cards) once the registry
  // has resolved it; runs once so the user can still change the dropdown afterward.
  const preselectApplied = useRef(false)
  useEffect(() => {
    if (preselectApplied.current) return
    const want = searchParams.get('pair')
    if (!want) { preselectApplied.current = true; return }
    const match = allPairs.find((p) => p.token.toLowerCase() === want.toLowerCase())
    if (match) { setPair(match.key); preselectApplied.current = true; return }
    // Give up only once the registry has actually fetched (not merely idle/disabled while the
    // public client hydrates) and the address still isn't in it.
    if (pairsQ.isFetched) preselectApplied.current = true
  }, [searchParams, allPairs, pairsQ.isFetched])

  useEffect(() => {
    if (!preselectApplied.current) return
    if (!pairByKey[pair]) setPair('ETH')
  }, [pairByKey, pair])

  // Route each launch to the right (unchanged) factory. Both factories share an identical launch/
  // predict signature, so one ABI encodes for either — only the target address changes.
  const isV2Only = !KNOWN_ADDRS.has(pairAsset.token.toLowerCase())
  const factory = isV2Only ? getV2FactoryAddress() : getFactoryAddress()

  const usdOfAsset = (a?: PairAsset): number | undefined => {
    if (!a) return undefined
    if (a.native) return ethPrice
    if (a.token.toLowerCase() === USDC.address.toLowerCase()) return 1
    return pairPrices.data?.[a.token.toLowerCase()] ?? prices.data?.[a.key]?.price
  }
  const pairedUsd = usdOfAsset(pairAsset)

  // The dev may pay their initial buy with ETH, USDC, or the paired asset itself.
  const payOptions = useMemo(() => {
    const base: PairAsset[] = [PAIR_BY_KEY['ETH'], PAIR_BY_KEY['USDC']]
    const t = pairAsset.token.toLowerCase()
    if (t !== PAIR_BY_KEY['ETH'].token.toLowerCase() && t !== PAIR_BY_KEY['USDC'].token.toLowerCase()) base.push(pairAsset)
    return base.filter((o, i, arr) => arr.findIndex((x) => x.key === o.key) === i)
  }, [pairAsset])
  const payAsset = payOptions.find((o) => o.key === payWith) ?? payOptions[0]
  const payUsd = usdOfAsset(payAsset)

  const supplyNum = Number(supply || '0')
  const startPriceUsd = supplyNum > 0 ? marketCap / supplyNum : 0
  const devBuyPay = Number(devBuy || '0')
  const devBuyUsd = payUsd ? devBuyPay * payUsd : undefined
  const devBuyPairedEquiv = pairedUsd && devBuyUsd ? devBuyUsd / pairedUsd : 0

  const preview = useMemo(() => {
    if (!(supplyNum > 0) || !pairedUsd) return undefined
    return previewLaunch({
      supply: supplyNum,
      pairedDecimals: pairAsset.decimals,
      startPriceUsdPerToken: startPriceUsd,
      pairedUsd,
      devBuyPaired: devBuyPairedEquiv,
      tickSpacing: DEFAULT_TICK_SPACING,
    })
  }, [supplyNum, pairAsset.decimals, startPriceUsd, pairedUsd, devBuyPairedEquiv])

  const validName = name.trim().length > 0
  const validSymbol = /^[A-Za-z0-9]{2,11}$/.test(symbol.trim())
  const validSupply = supplyNum > 0
  const canLaunch = validName && validSymbol && validSupply && isConnected && Boolean(factory) && Boolean(pairedUsd) && startPriceUsd > 0

  // Pick the fee tier whose pool actually has liquidity (deepest wins). A pool can EXIST but be
  // empty — routing through a zero-liquidity pool reverts the whole launch.
  async function bestFee(a: Address, b: Address): Promise<number | null> {
    let best: { fee: number; liq: bigint } | null = null
    for (const fee of V3_FEE_TIERS) {
      try {
        const pool = (await publicClient!.readContract({ address: V3_FACTORY, abi: v3FactoryAbi, functionName: 'getPool', args: [a, b, fee] })) as Address
        if (!pool || pool === zeroAddress) continue
        const liq = (await publicClient!.readContract({ address: pool, abi: v3PoolAbi, functionName: 'liquidity' })) as bigint
        if (liq > 0n && (!best || liq > best.liq)) best = { fee, liq }
      } catch { /* ignore */ }
    }
    return best ? best.fee : null
  }

  // Discover a v3 path payAsset -> paired (direct, or hopped through USDC).
  async function findV3Route(payTok: Address, paired: Address): Promise<{ tokens: Address[]; fees: number[] } | null> {
    const direct = await bestFee(payTok, paired)
    if (direct) return { tokens: [payTok, paired], fees: [direct] }
    const usdc = USDC.address
    if (payTok.toLowerCase() !== usdc.toLowerCase() && paired.toLowerCase() !== usdc.toLowerCase()) {
      const f1 = await bestFee(payTok, usdc)
      const f2 = await bestFee(usdc, paired)
      if (f1 && f2) return { tokens: [payTok, usdc, paired], fees: [f1, f2] }
    }
    return null
  }

  async function launch() {
    if (!walletClient || !publicClient || !address || !factory || pending.current) return
    if (!pairedUsd || startPriceUsd <= 0) {
      setError('pick a pair whose price is known')
      setState('error')
      return
    }
    setState('launching')
    setError(undefined)
    pending.current = true
    try {
      const finalImage = imageData || image.trim()

      const saltBytes = crypto.getRandomValues(new Uint8Array(32))
      const salt = ('0x' + Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('')) as Hex
      const predicted = (await publicClient.readContract({
        address: factory, abi: launchpadV2Abi, functionName: 'predict', args: [salt],
      })) as Address

      const supplyWei = parseUnits(supply, 18)
      const seedWei = supplyWei
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 1800)

      const plan = planSeed({
        token: predicted,
        paired: pairAsset.token,
        pairedDecimals: pairAsset.decimals,
        startPricePerTokenInPaired: startPriceUsd / pairedUsd,
        seedAmountWei: seedWei,
        fee: DEFAULT_FEE,
        tickSpacing: DEFAULT_TICK_SPACING,
        owner: factory,
        deadline,
      })

      // Seed buys: the dev buy (to the launcher) + optional anti-snipe wallets, all paid by the dev.
      const buys: { amount: bigint; recipient: Address }[] = []
      const devRaw = devBuyPay > 0 ? parseUnits(devBuy, payAsset.decimals) : 0n
      if (devRaw > 0n) buys.push({ amount: devRaw, recipient: address })
      for (const s of antiSnipe) {
        const raw = Number(s.amount) > 0 ? parseUnits(s.amount, payAsset.decimals) : 0n
        if (raw > 0n && /^0x[0-9a-fA-F]{40}$/.test(s.addr.trim())) buys.push({ amount: raw, recipient: s.addr.trim() as Address })
      }
      const totalPayIn = buys.reduce((a, b) => a + b.amount, 0n)

      let sb: { payAsset: Address; totalPayIn: bigint; preCommands: Hex; preInputs: Hex[]; amounts: bigint[]; recipients: Address[] } = {
        payAsset: pairAsset.token, totalPayIn: 0n, preCommands: '0x', preInputs: [], amounts: [], recipients: [],
      }
      let value = 0n
      if (totalPayIn > 0n) {
        let pre: { commands: Hex; inputs: Hex[] } = { commands: '0x', inputs: [] }
        if (payAsset.token.toLowerCase() !== pairAsset.token.toLowerCase()) {
          const route = await findV3Route(payAsset.token, pairAsset.token)
          if (!route) throw new Error(`no ${payAsset.ticker}→${pairAsset.ticker} route — pay with ${pairAsset.ticker} instead`)
          pre = buildPreRoute({ tokens: route.tokens, fees: route.fees, amountIn: totalPayIn })
        }
        sb = {
          payAsset: payAsset.token, totalPayIn, preCommands: pre.commands, preInputs: pre.inputs,
          amounts: buys.map((b) => b.amount), recipients: buys.map((b) => b.recipient),
        }
        if (payAsset.key === 'ETH') {
          value = totalPayIn
        } else {
          const alw = (await publicClient.readContract({
            address: payAsset.token, abi: erc20Abi, functionName: 'allowance', args: [address, factory],
          })) as bigint
          if (alw < totalPayIn) {
            const ha = await walletClient.writeContract({ address: payAsset.token, abi: erc20Abi, functionName: 'approve', args: [factory, totalPayIn] })
            await publicClient.waitForTransactionReceipt({ hash: ha })
          }
        }
      }

      const params = {
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        supply: supplyWei,
        pairedStock: pairAsset.token,
        seedAmount: seedWei,
        salt,
        description: description.trim(),
        image: finalImage,
        website: website.trim(),
        twitter: twitter.trim(),
        holdersShare: rewardMode === 'holders',
      }

      const hash = await walletClient.writeContract({
        address: factory, abi: launchpadV2Abi, functionName: 'launch',
        args: [params, plan.initCalldata, plan.modifyCalldata, sb], value,
      })
      await publicClient.waitForTransactionReceipt({ hash })

      try {
        const key = 'unistreet:launches'
        const arr = JSON.parse(localStorage.getItem(key) || '[]')
        arr.unshift({ address: predicted, name: params.name, symbol: params.symbol, pair, createdAt: Math.floor(Date.now() / 1000) })
        localStorage.setItem(key, JSON.stringify(arr))
      } catch { /* ignore */ }

      await queryClient.cancelQueries({ queryKey: ['launches'] })
      queryClient.setQueryData<LaunchRecord[]>(['launches'], (current = []) => [
        {
          address: predicted,
          name: params.name,
          symbol: params.symbol,
          description: params.description,
          image: params.image,
          website: params.website,
          twitter: params.twitter,
          pairedStock: params.pairedStock,
          createdAt: Math.floor(Date.now() / 1000),
        },
        ...current.filter((item) => item.address.toLowerCase() !== predicted.toLowerCase()),
      ])
      navigate(`/token/${predicted}`, { replace: true })
    } catch (e) {
      setState('error')
      setError((e as Error).message.split('\n')[0].slice(0, 200))
    } finally {
      pending.current = false
    }
  }

  const field = 'launch-field'
  const crossAsset = payAsset.token.toLowerCase() !== pairAsset.token.toLowerCase()

  return (
    <div className="launch-shell">
      <div className="launch-hero">
        <div className="terminal-chip mb-3 text-hood-accent">▸ permissionless launch<span className="animate-blink">_</span></div>
        <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[0.98]">
          Launch a token paired with assets <span className="text-lime-gradient">in one click</span>.
        </h1>
        <p className="mt-4 max-w-xl text-sm sm:text-base text-hood-dim leading-relaxed">Create the token, seed its market, and make the first buy in one focused flow.</p>
      </div>

      {!factory && (
        <div className="panel p-4 mb-4 border-hood-red/40">
          <div className="terminal-chip text-hood-red mb-1">✗ launchpad factory not deployed</div>
          <p className="text-hood-dim text-sm">Deploy the one-click launchpad factory from the admin page first, then come back here.</p>
        </div>
      )}

      <div className="launch-card">
        <div className="terminal-chip mb-3">1 · your token</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="terminal-chip mb-1">name</div>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My Token" className={field} />
          </div>
          <div>
            <div className="terminal-chip mb-1">symbol</div>
            <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="MYT" maxLength={11} className={field} />
          </div>
          <div>
            <div className="terminal-chip mb-1">total supply</div>
            <input value={supply} onChange={(e) => /^\d*$/.test(e.target.value) && setSupply(e.target.value)} className={field} />
          </div>
          <div>
            <div className="terminal-chip mb-1">decimals</div>
            <input value="18" disabled className={`${field} opacity-60`} />
          </div>
        </div>
        {!validSymbol && symbol.length > 0 && <div className="text-[11px] text-hood-red font-mono mt-2">symbol must be 2–11 letters/numbers</div>}
      </div>

      <div className="launch-card">
        <div className="terminal-chip mb-3">2 · market &amp; liquidity</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="terminal-chip mb-1">pair against{registryExtra.length ? ` · +${registryExtra.length} approved` : ''}</div>
            <select value={pair} onChange={(e) => setPair(e.target.value)} className={field}>
              {allPairs.map((p) => (
                <option key={p.key} value={p.key}>{p.ticker}{p.name && p.name !== p.ticker ? ` · ${p.name}` : ''}</option>
              ))}
            </select>
            <div className="terminal-chip mt-1 text-hood-faint">{isV2Only ? 'via v2 launcher' : 'via auto-distribute launcher'}</div>
          </div>
          <div>
            <div className="terminal-chip mb-1">dev initial buy — pay with</div>
            <select value={payAsset.key} onChange={(e) => setPayWith(e.target.value)} className={field}>
              {payOptions.map((o) => (
                <option key={o.key} value={o.key}>{o.ticker}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="terminal-chip mb-1 mt-3">dev initial buy (in {payAsset.ticker})</div>
        <input value={devBuy} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setDevBuy(e.target.value)} placeholder={payAsset.key === 'ETH' ? '0.05' : '100'} className={field} />

        <div className="terminal-chip mb-1 mt-3">anti-snipe buys <span className="text-hood-faint">(optional · you pay, tokens drop to each wallet at launch — beats snipers in)</span></div>
        {antiSnipe.map((s, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2 mb-2">
            <input value={s.amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setAntiSnipe(antiSnipe.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} placeholder={payAsset.ticker} className={field} />
            <input value={s.addr} onChange={(e) => setAntiSnipe(antiSnipe.map((x, j) => (j === i ? { ...x, addr: e.target.value } : x)))} placeholder="0x wallet address…" className={`${field} ${s.addr && !/^0x[0-9a-fA-F]{40}$/.test(s.addr.trim()) ? 'border-hood-red' : ''}`} />
            <button type="button" onClick={() => setAntiSnipe(antiSnipe.filter((_, j) => j !== i))} className="text-hood-red font-mono px-2" title="remove">✕</button>
          </div>
        ))}
        {antiSnipe.length < 4 && (
          <button type="button" onClick={() => setAntiSnipe([...antiSnipe, { amount: '', addr: '' }])} className="terminal-chip text-hood-accent hover:underline">
            + add wallet ({4 - antiSnipe.length} left)
          </button>
        )}

        <div className="terminal-chip mb-1 mt-4">starting market cap</div>
        <div className="grid grid-cols-5 gap-2">
          {MARKET_CAPS.map((mc) => (
            <button key={mc} type="button" onClick={() => setMarketCap(mc)}
              className={`rounded-xl border px-2 py-2 text-sm font-mono transition-colors ${marketCap === mc ? 'border-hood-green bg-hood-green/10 text-hood-accent' : 'border-hood-line bg-hood-card text-hood-dim hover:border-hood-green/50'}`}>
              {mc >= 1000 ? `${mc / 1000}k` : mc}
            </button>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="terminal-chip">fee rewards</div>
          <div className="rounded-full border border-hood-line bg-hood-panel px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider text-hood-dim">
            1% pool fee
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl border border-hood-line bg-hood-panel/60 p-1.5">
          <button type="button" onClick={() => setRewardMode('dev')} aria-pressed={rewardMode === 'dev'}
            className={`flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left transition-all ${rewardMode === 'dev' ? 'bg-hood-card text-hood-ink shadow-[0_6px_18px_rgba(0,0,0,0.16)] ring-1 ring-hood-green/40' : 'text-hood-dim hover:bg-hood-card/60'}`}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${rewardMode === 'dev' ? 'border-hood-green bg-hood-green text-hood-cream' : 'border-hood-line'}`}>
              {rewardMode === 'dev' && <span className="text-[10px]">✓</span>}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">Developer</span>
              <span className="block truncate font-mono text-[9px] uppercase tracking-wider text-hood-faint">90% to you</span>
            </span>
          </button>
          <button type="button" onClick={() => setRewardMode('holders')} aria-pressed={rewardMode === 'holders'}
            className={`flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left transition-all ${rewardMode === 'holders' ? 'bg-hood-card text-hood-ink shadow-[0_6px_18px_rgba(0,0,0,0.16)] ring-1 ring-hood-green/40' : 'text-hood-dim hover:bg-hood-card/60'}`}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${rewardMode === 'holders' ? 'border-hood-green bg-hood-green text-hood-cream' : 'border-hood-line'}`}>
              {rewardMode === 'holders' && <span className="text-[10px]">✓</span>}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">Holders</span>
              <span className="block truncate font-mono text-[9px] uppercase tracking-wider text-hood-faint">90% shared</span>
            </span>
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-wider text-hood-faint">
          <span>Paid in {pairAsset.ticker}</span>
          <span aria-hidden>·</span>
          <span>Token fees burned</span>
          <span aria-hidden>·</span>
          <span>Liquidity locked</span>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <div className="rounded-2xl border border-hood-line bg-hood-panel/60 p-4">
            <div className="terminal-chip mb-2">Starting FDV</div>
            <div className="font-mono text-base font-bold text-hood-ink">{formatUsd(marketCap, { compact: true })}</div>
          </div>
          <div className="rounded-2xl border border-hood-line bg-hood-panel/60 p-4">
            <div className="terminal-chip mb-2">Start price</div>
            <div className="font-mono text-base font-bold text-hood-ink">{startPriceUsd > 0 ? formatUsd(startPriceUsd) : '—'}</div>
            {startPriceUsd > 0 && preview && <div className="mt-1 font-mono text-[10px] text-hood-faint">{formatQty(preview.startPriceInPaired, 6)} {pairAsset.ticker}</div>}
          </div>
          <div className="rounded-2xl border border-hood-line bg-hood-panel/60 p-4">
            <div className="terminal-chip mb-2">Liquidity</div>
            <div className="text-sm font-semibold text-hood-ink">100% seeded</div>
            <div className="mt-1 font-mono text-[10px] text-hood-faint">One-sided</div>
          </div>
        </div>

        {devBuyPay > 0 && preview && (
          <div className="mt-2 grid gap-px overflow-hidden rounded-2xl border border-hood-green/30 bg-hood-line sm:grid-cols-3">
            <div className="bg-hood-green/5 p-4">
              <div className="terminal-chip mb-1 text-hood-accent">You receive ≈</div>
              <div className="font-mono text-sm font-bold text-hood-ink">{formatQty(preview.devBuyTokens, 0)} {symbol || 'TOKEN'}</div>
            </div>
            <div className="bg-hood-green/5 p-4">
              <div className="terminal-chip mb-1 text-hood-accent">You spend</div>
              <div className="font-mono text-sm font-bold text-hood-ink">{formatQty(devBuyPay, 4)} {payAsset.ticker}</div>
              {devBuyUsd !== undefined && devBuyUsd > 0 && <div className="mt-1 font-mono text-[10px] text-hood-faint">{formatUsd(devBuyUsd)}{crossAsset ? ` → ${pairAsset.ticker}` : ''}</div>}
            </div>
            <div className="bg-hood-green/5 p-4">
              <div className="terminal-chip mb-1 text-hood-accent">FDV after buy</div>
              <div className="font-mono text-sm font-bold text-hood-ink">{formatUsd(preview.postBuyFdv, { compact: true })}</div>
            </div>
          </div>
        )}

      </div>

      <div className="launch-card">
        <div className="terminal-chip mb-1">3 · identity</div>
        <div className="flex items-center gap-3 my-3">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
          <button type="button" onClick={() => fileRef.current?.click()} title="Upload a logo"
            className="relative w-14 h-14 rounded-full bg-hood-card border border-hood-line hover:border-hood-green flex items-center justify-center overflow-hidden group shrink-0">
            {imagePreview || image.trim() ? (
              <img src={imagePreview || ipfsToHttp(image.trim())} alt="" className="w-full h-full object-cover" onError={(e) => ((e.target as HTMLImageElement).style.opacity = '0.2')} />
            ) : (
              <span className="text-hood-faint text-lg">＋</span>
            )}
            <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-mono">upload</span>
          </button>
          <div className="flex-1">
            <div className="terminal-chip mb-1">
              logo · {imageErr
                ? <span className="text-hood-red">✗ {imageErr}</span>
                : imageFile
                  ? <span className="text-hood-accent">✓ {imageFile.name} — {(imageBytes / 1024).toFixed(1)} KB, stored on-chain</span>
                  : 'click the circle to upload, or paste a URL'}
            </div>
            <input value={image} disabled={Boolean(imageFile)}
              onChange={(e) => { setImage(e.target.value); setImageFile(null); setImagePreview(''); setImageData(''); setImageBytes(0); setImageErr(undefined) }}
              placeholder="https://…   or   ipfs://…" className={`${field} ${imageFile ? 'opacity-50' : ''}`} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <div className="terminal-chip mb-1">website</div>
            <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" className={field} />
          </div>
          <div>
            <div className="terminal-chip mb-1">X (twitter)</div>
            <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="https://x.com/…" className={field} />
          </div>
        </div>
        <div>
          <div className="terminal-chip mb-1">description</div>
          <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 500))} placeholder="What is your token about?" rows={3}
            className={`${field} resize-none`} />
          <div className="terminal-chip text-right mt-1">{description.length}/500</div>
        </div>
      </div>

      {error && <div className="font-mono text-xs text-hood-red mb-3 break-all">✗ {error}</div>}

      <button className="btn-primary launch-submit w-full" onClick={launch} disabled={!canLaunch || state === 'launching'}>
        {state === 'launching'
          ? 'Launching… confirm in wallet'
          : !isConnected
            ? 'Connect a wallet to launch'
            : !factory
              ? 'Factory not deployed yet'
              : payAsset.key === 'ETH'
                ? 'Launch — one transaction'
                : `Launch (approve ${payAsset.ticker} + one launch tx)`}
      </button>
    </div>
  )
}
