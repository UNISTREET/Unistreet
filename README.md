<p align="center">
  <img src="public/logo.png" alt="Unistreet" width="112" />
</p>

<h1 align="center">Unistreet</h1>

<p align="center">
  <strong>Markets without the middlemen.</strong><br />
  A permissionless, non-custodial terminal for tokenized markets and community launches on Ethereum.
</p>

<p align="center">
  <a href="https://x.com/unistreetsx">X / Twitter</a>
  ·
  <a href="https://t.me/unistreetportal">Telegram</a>
  ·
  <a href="https://etherscan.io/address/0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825">Launch Factory</a>
</p>

---

## Overview

Unistreet brings tokenized US stocks, ETFs, and community-created markets into one wallet-native interface. Users can discover markets, follow live onchain activity, trade through Uniswap, launch paired tokens, and manage rewards without handing custody of their assets or private keys to Unistreet.

The application runs on Ethereum mainnet and is designed around four principles:

- **Permissionless:** Launch a token paired with a supported asset in one flow.
- **Non-custodial:** Trades settle from the connected wallet; Unistreet never holds user funds.
- **Transparent:** Prices, swaps, holders, rewards, and contract activity come from public onchain data.
- **Uniswap-powered:** Liquidity and execution use Uniswap infrastructure.

## What You Can Do

### Trade tokenized markets

Browse supported tokenized stocks and ETFs, view live market information, and swap directly from a connected Ethereum wallet.

### Launch community tokens

Create a fixed-supply token, pair it with a supported asset, seed its market, and make it immediately discoverable and tradable.

### Follow markets in real time

Token pages combine live price charts, onchain transactions, holder data, market statistics, pool age, creator information, and reward actions in a responsive trading layout.

### Earn and distribute rewards

Each launch selects a reward model:

- **Holder share:** Paired-asset rewards are distributed to token holders.
- **Developer share:** Paired-asset rewards are claimable by the token launcher.

The launched-token side of collected fees is burned according to the launch contract's fee flow.

## How It Works

1. **Tokenized markets** — Trade supported tokenized assets issued by Ondo Finance from your wallet.
2. **Onchain prices** — Market information is derived from live Uniswap pools and public market data.
3. **Wallet settlement** — Swaps settle onchain; Unistreet does not custody assets or private keys.
4. **Permissionless launches** — New tokens are created, paired, and opened for trading in one transaction flow.

## Launch Safety Model

- **Fixed supply:** Supply is minted once at launch and seeded into the pool. There is no post-launch mint function.
- **Locked liquidity:** The factory holds the LP position rather than the launcher, preventing launcher-controlled liquidity removal.
- **Minimal proxies:** Launches use EIP-1167 clones of a published token implementation for a consistent and verifiable deployment path.
- **Deflationary fees:** The launched-token portion of collected fees is burned while paired-asset fees follow the chosen reward model.

## Technology

- React 18 and TypeScript
- Vite
- Tailwind CSS
- wagmi and viem
- TanStack Query
- Lightweight Charts
- Uniswap v4 infrastructure
- Ethereum mainnet

## Local Development

### Requirements

- Node.js 18 or newer
- npm
- An Ethereum wallet browser extension or wallet app

### Setup

```bash
git clone https://github.com/UNISTREET/Unistreet.git
cd Unistreet
npm install
npm run dev
```

Vite starts the development server at `http://localhost:5173` by default. To use another port:

```bash
$env:PORT=3100
npm run dev
```

### Environment Variables

Create `.env.local` only when you need to override the application defaults.

```env
VITE_WALLETCONNECT_PROJECT_ID=
VITE_FACTORY_ADDRESS=0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825
VITE_FACTORY_V2=
VITE_ADMIN_PATH=/admin
VITE_ADMIN_WALLET=0xfF7fB7dd56a86727f7c67C4b2b7C6F536F98a0f4
```

| Variable | Purpose |
| --- | --- |
| `VITE_WALLETCONNECT_PROJECT_ID` | Optional 32-character Reown project ID for WalletConnect. |
| `VITE_FACTORY_ADDRESS` | Overrides the factory used for new launches. |
| `VITE_FACTORY_V2` | Optional V2 factory for admin-approved paired assets. |
| `VITE_ADMIN_PATH` | Overrides the local admin route. |
| `VITE_ADMIN_WALLET` | Wallet allowed to access admin actions. |

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Type-check and create a production build. |
| `npm run preview` | Preview the production build locally. |

## Production Builds

Run:

```bash
npm run build
```

The generated site is written to `dist/`. This repository also includes ready-to-host release packages:

- `unistreets-build-latest/` — Static production site with its asset directory.
- `unistreets-build-latest.zip` — Zipped static production site.
- `unistreet-hosting-contracts-latest/` — Static site plus the application ABI, configuration, and deployment modules.
- `unistreet-hosting-contracts-latest.zip` — Zipped hosting and contract bundle.

The included `.htaccess` and `_redirects` files provide single-page application routing support for common static hosts.

## Contract Registry

### Unistreet

| Contract | Network | Address | Status |
| --- | --- | --- | --- |
| Launch factory | Ethereum | [`0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825`](https://etherscan.io/address/0xfb60cd0b36ad4bd839b91767a6ad9055ab6ad825) | Current, verified |
| Token implementation | Ethereum | [`0x40f8727fc5686b6f3af581f3ce551bd0278cc0e0`](https://etherscan.io/address/0x40f8727fc5686b6f3af581f3ce551bd0278cc0e0) | Current, verified |
| Launch factory | Ethereum | [`0x282ab97b8c00972ff6f15ca9ab17843be5e8a017`](https://etherscan.io/address/0x282ab97b8c00972ff6f15ca9ab17843be5e8a017) | Legacy |
| Token implementation | Ethereum | [`0xffccd4c48286bda810603451eab00cf2cbd3e9bb`](https://etherscan.io/address/0xffccd4c48286bda810603451eab00cf2cbd3e9bb) | Legacy, verified |

### Infrastructure

| Contract | Address |
| --- | --- |
| Uniswap v4 PoolManager | [`0x000000000004444c5dc75cB358380D2e3dE08A90`](https://etherscan.io/address/0x000000000004444c5dc75cB358380D2e3dE08A90) |
| Uniswap v4 PositionManager | [`0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e`](https://etherscan.io/address/0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e) |

## Repository Structure

```text
public/                         Static assets and hosting redirects
src/abi/                        Contract interfaces
src/components/                 Shared interface components
src/config/                     Chain, market, and contract configuration
src/deploy/                     Launch contract artifacts
src/hooks/                      Onchain and market data hooks
src/lib/                        Routing, pricing, math, and wallet utilities
src/pages/                      Markets, trade, launch, token, portfolio, and about pages
unistreets-build-latest/        Ready-to-host production build
unistreet-hosting-contracts-latest/  Hosting build with contract modules
```

## Risk Disclosure

Unistreet is an independent, non-custodial interface and does not provide investment advice. Tokenized stocks are issued by Ondo Finance and may be intended only for eligible non-US persons. Users are responsible for determining their eligibility and complying with local laws and regulations.

Community-created tokens can be highly volatile, may have limited liquidity, and can lose all value. Review token information and verify contracts before interacting. Unistreet is not affiliated with Ondo Finance, Uniswap Labs, or any company represented by a listed market.

## Community

- X: [@unistreetsx](https://x.com/unistreetsx)
- Telegram: [Unistreet Portal](https://t.me/unistreetportal)

---

<p align="center">Built for open, self-custodial markets on Ethereum.</p>
