import { Link } from 'react-router-dom'

const EXPLORER = 'https://etherscan.io'

type Contract = { label: string; addr: string; verified?: boolean; note?: string }

const CONTRACTS: Contract[] = [
  { label: 'Launch factory', addr: '0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825', verified: true, note: 'current' },
  { label: 'Token implementation', addr: '0x40f8727fc5686b6f3af581f3ce551bd0278cc0e0', verified: true, note: 'current' },
  { label: 'Launch factory', addr: '0x282ab97b8c00972ff6f15ca9ab17843be5e8a017', note: 'legacy' },
  { label: 'Token implementation', addr: '0xffccd4c48286bda810603451eab00cf2cbd3e9bb', verified: true, note: 'legacy' },
]

const INFRA: Contract[] = [
  { label: 'Uniswap v4 PoolManager', addr: '0x000000000004444c5dc75cB358380D2e3dE08A90' },
  { label: 'Uniswap v4 PositionManager', addr: '0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e' },
]

const HOW_IT_WORKS = [
  {
    number: '01',
    title: 'Tokenized markets',
    copy: 'Trade tokenized US stocks and ETFs issued by Ondo Finance directly from your wallet.',
  },
  {
    number: '02',
    title: 'Onchain prices',
    copy: 'Market data streams from live Uniswap pools through DexScreener—no private price feed required.',
  },
  {
    number: '03',
    title: 'Wallet settlement',
    copy: 'Trades settle on Uniswap. unistreet never takes custody of your assets or private keys.',
  },
  {
    number: '04',
    title: 'Permissionless launch',
    copy: 'Create a token paired with a supported tokenized asset and open its market in one flow.',
  },
]

const SAFETY_MODEL = [
  {
    title: 'Fixed supply',
    copy: 'Supply is minted once at launch and seeded into the pool. There is no mint function after launch.',
  },
  {
    title: 'Locked liquidity',
    copy: 'The LP position is held by the factory rather than the launcher, preventing liquidity removal.',
  },
  {
    title: 'Deflationary fees',
    copy: 'The launched-token side of collected fees is burned while paired-asset fees are routed by the selected reward model.',
  },
  {
    title: 'Holder rewards',
    copy: 'Holder-share launches route rewards to token holders; developer-share launches route them to the launcher.',
  },
]

function AddressRow({ label, addr, verified, note }: Contract) {
  const compact = `${addr.slice(0, 6)}…${addr.slice(-4)}`

  return (
    <a
      href={`${EXPLORER}/address/${addr}`}
      target="_blank"
      rel="noreferrer"
      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-3 py-3 transition-colors hover:bg-hood-green/5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-hood-ink transition-colors group-hover:text-hood-accent">{label}</span>
        {note && (
          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider ${note === 'current' ? 'border-hood-green/40 text-hood-accent' : 'border-hood-line text-hood-faint'}`}>
            {note}
          </span>
        )}
        {verified && <span className="font-mono text-[9px] uppercase tracking-wider text-chart-up">Verified</span>}
      </div>
      <span className="font-mono text-[11px] text-hood-dim transition-colors group-hover:text-hood-accent">
        <span className="md:hidden">{compact}</span>
        <span className="hidden md:inline">{addr}</span>
        <span aria-hidden> ↗</span>
      </span>
    </a>
  )
}

export default function About() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 sm:space-y-7">
      <section className="relative overflow-hidden rounded-[2rem] border border-hood-line bg-hood-card/80 px-5 py-8 shadow-[0_24px_90px_rgba(0,0,0,0.18)] sm:px-9 sm:py-12 lg:px-12 lg:py-14">
        <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-hood-green/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-hood-greenDeep/10 blur-3xl" />

        <div className="relative max-w-4xl">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <span className="terminal-chip text-hood-accent">About unistreet</span>
            <span className="h-px w-10 bg-hood-green/50" />
            <span className="terminal-chip">Ethereum mainnet</span>
          </div>
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-[0.98] tracking-tight sm:text-5xl lg:text-6xl">
            Markets without the <span className="text-lime-gradient">middlemen.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-hood-dim sm:text-lg">
            A permissionless terminal for trading tokenized US stocks, ETFs, and community-launched markets on Ethereum. No account, no custody—just your wallet.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/home" className="btn-primary inline-flex min-h-11 items-center gap-2">
              Explore markets <span aria-hidden>→</span>
            </Link>
            <Link to="/launch" className="btn-ghost inline-flex min-h-11 items-center gap-2">
              Launch a token <span aria-hidden>↗</span>
            </Link>
          </div>
        </div>

        <div className="relative mt-9 grid grid-cols-2 overflow-hidden rounded-2xl border border-hood-line bg-hood-panel/60 sm:grid-cols-4">
          {['Permissionless', 'Non-custodial', 'Uniswap powered', 'Onchain settlement'].map((item, index) => (
            <div key={item} className={`px-4 py-4 ${index % 2 === 0 ? 'border-r border-hood-line' : ''} ${index < 2 ? 'border-b border-hood-line sm:border-b-0' : ''} sm:border-r sm:last:border-r-0`}>
              <div className="mb-2 h-1.5 w-1.5 rounded-full bg-hood-green shadow-[0_0_10px_rgba(196,48,43,0.8)]" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-hood-dim sm:text-[11px]">{item}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4 px-1">
          <div>
            <div className="terminal-chip mb-2 text-hood-accent">How it works</div>
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Simple by design.</h2>
          </div>
          <span className="hidden max-w-xs text-right text-xs leading-relaxed text-hood-faint sm:block">Open infrastructure, transparent execution, self-custody.</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS.map((item) => (
            <article key={item.number} className="panel group min-h-48 p-5 transition-all hover:-translate-y-1 hover:border-hood-green/50 hover:shadow-glowSm">
              <div className="mb-8 flex items-center justify-between">
                <span className="font-mono text-xs text-hood-accent">{item.number}</span>
                <span className="h-7 w-7 rounded-full border border-hood-line transition-colors group-hover:border-hood-green" />
              </div>
              <h3 className="mb-2 text-base font-bold text-hood-ink">{item.title}</h3>
              <p className="text-sm leading-relaxed text-hood-dim">{item.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="panel relative overflow-hidden p-5 sm:p-7">
          <div className="pointer-events-none absolute right-0 top-0 h-40 w-40 rounded-full bg-hood-green/10 blur-3xl" />
          <div className="relative">
            <div className="terminal-chip mb-3 text-hood-accent">Launch protocol</div>
            <h2 className="max-w-md font-display text-2xl font-bold leading-tight sm:text-3xl">Built to be readable, verifiable, and hard to rug.</h2>
            <p className="mt-4 text-sm leading-relaxed text-hood-dim">
              Every launch is an EIP-1167 minimal-proxy clone of a published implementation. The launch path stays consistent, while each token keeps its own market and reward configuration.
            </p>
            <div className="mt-6 rounded-2xl border border-hood-line bg-hood-panel/60 p-4">
              <div className="terminal-chip mb-2">Fee flow</div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-hood-dim">
                <span className="rounded-lg bg-hood-card px-2.5 py-2 text-hood-ink">Swap fees</span>
                <span aria-hidden>→</span>
                <span className="rounded-lg bg-hood-card px-2.5 py-2 text-hood-ink">Collect</span>
                <span aria-hidden>→</span>
                <span className="rounded-lg border border-hood-green/30 bg-hood-green/5 px-2.5 py-2 text-hood-accent">Burn + rewards</span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {SAFETY_MODEL.map((item, index) => (
            <article key={item.title} className="panel p-5">
              <div className="mb-5 flex h-9 w-9 items-center justify-center rounded-xl border border-hood-green/30 bg-hood-green/5 font-mono text-xs text-hood-accent">
                {String(index + 1).padStart(2, '0')}
              </div>
              <h3 className="mb-2 font-bold text-hood-ink">{item.title}</h3>
              <p className="text-sm leading-relaxed text-hood-dim">{item.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-hood-line px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-7">
          <div>
            <div className="terminal-chip mb-2 text-hood-accent">Contract registry</div>
            <h2 className="font-display text-2xl font-bold">Verify everything.</h2>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-hood-dim">Official application contracts and the Uniswap v4 infrastructure they use on Ethereum mainnet.</p>
        </div>
        <div className="grid gap-5 p-2 sm:p-4 lg:grid-cols-2 lg:gap-0">
          <div className="lg:border-r lg:border-hood-line lg:pr-4">
            <div className="terminal-chip px-3 pb-2 pt-3">Unistreet</div>
            <div className="divide-y divide-hood-line/60">
              {CONTRACTS.map((contract) => <AddressRow key={contract.addr} {...contract} />)}
            </div>
          </div>
          <div className="lg:pl-4">
            <div className="terminal-chip px-3 pb-2 pt-3">Built on</div>
            <div className="divide-y divide-hood-line/60">
              {INFRA.map((contract) => <AddressRow key={contract.addr} {...contract} />)}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-hood-red/30 bg-hood-red/5 px-5 py-5 sm:flex sm:items-start sm:gap-6 sm:px-7">
        <div className="terminal-chip mb-3 shrink-0 text-hood-red sm:mb-0 sm:pt-0.5">Important</div>
        <p className="text-xs leading-relaxed text-hood-dim sm:text-sm">
          Not investment advice. Tokenized stocks are issued by Ondo Finance and are intended for eligible non-US persons; you are responsible for your own eligibility and local regulations. Community-created tokens can be highly volatile or go to zero. unistreet is an independent, non-custodial interface and is not affiliated with Ondo, Uniswap, or any listed company.
        </p>
      </section>
    </div>
  )
}
