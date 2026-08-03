import type { Address } from 'viem'

export { launchpadFactoryArtifact, launchpadFactoryAbi } from '../deploy/launchpad'
export { launchpadAutoArtifact, launchpadAutoAbi } from '../deploy/launchpadAuto'
export { launchpadV2Artifact, launchpadV2Abi } from '../deploy/launchpadV2'

const LS_KEY = 'unistreet:factory'
const LS_V2 = 'unistreet:factory-v2'
const isAddr = (v: string) => /^0x[0-9a-fA-F]{40}$/.test(v)

// The auto push-distribute factory — new launches go here (anti-snipe seed buys + one-click Distribute).
const AUTO_FACTORY = '0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825' as Address
// The legacy factory (holds the first launches: JACKET/BAAPL/USDC test). Still read for discovery.
const LEGACY_FACTORY = '0x282ab97b8c00972ff6f15ca9ab17843be5e8a017' as Address
// The V2 launcher (deployed) — pair against any admin-approved asset (WBTC/DOGE/SHIB/PEPE/stocks).
const V2_FACTORY = '0xd5799fd858d9163e75d28b2e4f68cf8569167ad8' as Address

function fromLS(): Address | undefined {
  try {
    const ls = localStorage.getItem(LS_KEY)
    if (ls && isAddr(ls)) return ls as Address
  } catch { /* ignore */ }
  return undefined
}

// Factory that NEW launches go through: env override → this browser's deployed one → the auto factory.
export function getFactoryAddress(): Address | undefined {
  const env = import.meta.env.VITE_FACTORY_ADDRESS as string | undefined
  if (env && isAddr(env)) return env as Address
  return fromLS() ?? AUTO_FACTORY
}

// Every factory to READ launches from, so legacy and auto tokens both appear in any browser.
export function getAllFactories(): Address[] {
  const set = new Set<string>()
  const env = import.meta.env.VITE_FACTORY_ADDRESS as string | undefined
  if (env && isAddr(env)) set.add(env.toLowerCase())
  const ls = fromLS()
  if (ls) set.add(ls.toLowerCase())
  const v2ls = getV2FactoryAddress()
  if (v2ls) set.add(v2ls.toLowerCase())
  set.add(AUTO_FACTORY.toLowerCase())
  set.add(LEGACY_FACTORY.toLowerCase())
  return [...set] as Address[]
}

export function saveFactoryAddress(addr: string) {
  try {
    localStorage.setItem(LS_KEY, addr)
  } catch { /* ignore */ }
}

// V2 launcher — pairs against any admin-approved asset (owner-managed registry).
export function getV2FactoryAddress(): Address | undefined {
  const env = import.meta.env.VITE_FACTORY_V2 as string | undefined
  if (env && isAddr(env)) return env as Address
  try {
    const ls = localStorage.getItem(LS_V2)
    if (ls && isAddr(ls)) return ls as Address
  } catch { /* ignore */ }
  return V2_FACTORY
}

export function saveV2FactoryAddress(addr: string) {
  try {
    localStorage.setItem(LS_V2, addr)
  } catch { /* ignore */ }
}
