import type { Address } from 'viem'

export type AssetKind = 'stock' | 'etf' | 'token'

export interface OndoAsset {
  symbol: string
  ticker: string
  name: string
  kind: AssetKind
  sector: string
  token: Address
  decimals: number
  color: string
  logoURI: string
}

export const USDC = {
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address,
  symbol: 'USDC',
  decimals: 6,
}

export const WETH: Address = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

const logo = (sym: string) => `https://cdn.ondo.finance/tokens/logos/${sym.toLowerCase()}_160x160.png`

export const ONDO_ASSETS: OndoAsset[] = [
  { symbol: 'NVDAon', ticker: 'NVDA', name: 'NVIDIA', kind: 'stock', sector: 'Semiconductors', token: '0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE', decimals: 18, color: '#76B900', logoURI: logo('nvdaon') },
  { symbol: 'AAPLon', ticker: 'AAPL', name: 'Apple', kind: 'stock', sector: 'Technology', token: '0x14c3abF95Cb9C93a8b82C1CdCB76D72Cb87b2d4c', decimals: 18, color: '#A2AAAD', logoURI: logo('aaplon') },
  { symbol: 'TSLAon', ticker: 'TSLA', name: 'Tesla', kind: 'stock', sector: 'Automotive & Energy', token: '0xf6b1117ec07684D3958caD8BEb1b302bfD21103f', decimals: 18, color: '#E82127', logoURI: logo('tslaon') },
  { symbol: 'GOOGLon', ticker: 'GOOGL', name: 'Alphabet', kind: 'stock', sector: 'Technology', token: '0xbA47214eDd2bb43099611b208f75E4b42FDcfEDc', decimals: 18, color: '#4285F4', logoURI: logo('googlon') },
  { symbol: 'AMZNon', ticker: 'AMZN', name: 'Amazon', kind: 'stock', sector: 'E-Commerce & Cloud', token: '0xbb8774FB97436d23d74C1b882E8E9A69322cFD31', decimals: 18, color: '#FF9900', logoURI: logo('amznon') },
  { symbol: 'MSFTon', ticker: 'MSFT', name: 'Microsoft', kind: 'stock', sector: 'Technology', token: '0xB812837b81a3a6b81d7CD74CfB19A7f2784555E5', decimals: 18, color: '#00A4EF', logoURI: logo('msfton') },
  { symbol: 'CRCLon', ticker: 'CRCL', name: 'Circle', kind: 'stock', sector: 'Fintech & Stablecoins', token: '0x3632DEa96A953C11dac2f00b4A05a32CD1063fAE', decimals: 18, color: '#4F7DF9', logoURI: logo('crclon') },
  { symbol: 'SPYon', ticker: 'SPY', name: 'SPDR S&P 500 ETF', kind: 'etf', sector: 'Broad Market Index', token: '0xFeDC5f4a6c38211c1338aa411018DFAf26612c08', decimals: 18, color: '#1E88E5', logoURI: logo('spyon') },
  { symbol: 'QQQon', ticker: 'QQQ', name: 'Invesco QQQ ETF', kind: 'etf', sector: 'Nasdaq 100 Index', token: '0x0e397938C1Aa0680954093495B70A9F5e2249aBa', decimals: 18, color: '#6C5CE7', logoURI: logo('qqqon') },
]

export const ONDO_BY_SYMBOL: Record<string, OndoAsset> = Object.fromEntries(
  ONDO_ASSETS.map((a) => [a.symbol, a]),
)

export interface PairAsset {
  key: string
  ticker: string
  name: string
  token: Address
  decimals: number
  logoURI?: string
  native?: boolean
}

export const PAIR_ASSETS: PairAsset[] = [
  { key: 'ETH', ticker: 'ETH', name: 'Ethereum', token: WETH, decimals: 18, native: true },
  { key: 'USDC', ticker: 'USDC', name: 'USD Coin', token: USDC.address, decimals: 6 },
  ...ONDO_ASSETS.map((a) => ({ key: a.symbol, ticker: a.ticker, name: a.name, token: a.token, decimals: a.decimals, logoURI: a.logoURI })),
]

export const PAIR_BY_KEY: Record<string, PairAsset> = Object.fromEntries(PAIR_ASSETS.map((p) => [p.key, p]))

