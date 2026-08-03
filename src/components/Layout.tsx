import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import ConnectButton from './ConnectButton'
import ThemeToggle from './ThemeToggle'
import DisclaimerGate from './DisclaimerGate'

const NAV = [
  { to: '/home', label: 'Markets', icon: '◈' },
  { to: '/trade', label: 'Trade', icon: '⇄' },
  { to: '/launch', label: 'Launch', icon: '✦' },
  { to: '/portfolio', label: 'Portfolio', icon: '▦' },
]

function BrandMark() {
  const [failed, setFailed] = useState(false)
  if (failed) return <MarkFallback />
  return (
    <img
      src="/logo.png"
      alt="unistreet"
      width={34}
      height={34}
      className="rounded-xl shrink-0"
      onError={() => setFailed(true)}
    />
  )
}

function MarkFallback() {
  return (
    <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="usGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5F0E6" />
          <stop offset="100%" stopColor="#D8CFBE" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#0B0A09" stroke="#2E2620" />
      <path d="M14 44 L26 30 L36 38 L50 18" fill="none" stroke="url(#usGrad)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 18 L50 29 M50 18 L39 18" fill="none" stroke="#C4302B" strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="min-h-screen flex flex-col">
      <DisclaimerGate />
      <header className="sticky top-0 z-40 backdrop-blur-md bg-hood-bg/80 border-b border-hood-line">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-6">
          <NavLink to="/home" className="flex items-center gap-2.5 group shrink-0">
            <BrandMark />
            <div className="leading-tight">
              <div className="font-display font-bold text-xl tracking-tight text-hood-cream leading-none">unistreet</div>
              <div className="terminal-chip hidden sm:block mt-0.5">WALL STREET · ONCHAIN</div>
            </div>
          </NavLink>

          <nav className="hidden sm:flex items-center gap-1 ml-6">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  `px-3.5 py-2 rounded-full text-sm font-semibold transition-all flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-hood-green/10 text-hood-accent border border-hood-green/40'
                      : 'text-hood-dim hover:text-hood-ink border border-transparent'
                  }`
                }
              >
                <span className="font-mono">{n.icon}</span>
                <span>{n.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <ConnectButton />
            <button
              className="sm:hidden w-9 h-9 rounded-full border border-hood-line flex items-center justify-center text-hood-dim hover:text-hood-accent hover:border-hood-green transition-colors shrink-0"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="sm:hidden border-t border-hood-line bg-hood-bg/95 backdrop-blur-md">
            <div className="max-w-6xl mx-auto px-4 py-2 flex flex-col">
              {NAV.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `px-3 py-3 rounded-xl font-semibold flex items-center gap-3 transition-colors ${
                      isActive ? 'bg-hood-green/10 text-hood-accent' : 'text-hood-dim hover:text-hood-ink'
                    }`
                  }
                >
                  <span className="font-mono w-5 text-center">{n.icon}</span>
                  {n.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-8">
        <Outlet />
      </main>

      <footer className="border-t border-hood-line py-6 mt-10">
        <div className="max-w-6xl mx-auto px-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="terminal-chip">unistreet</div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 ml-auto">
            <NavLink to="/about" className="terminal-chip hover:text-hood-accent transition-colors">
              about ▸
            </NavLink>
            <a href="https://x.com/unistreetsx" target="_blank" rel="noreferrer" className="terminal-chip hover:text-hood-accent transition-colors">
              X ↗
            </a>
            <a href="https://t.me/unistreetportal" target="_blank" rel="noreferrer" className="terminal-chip hover:text-hood-accent transition-colors">
              telegram ↗
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
