import { encodeAbiParameters, encodeFunctionData, type Address } from 'viem'
import {
  getSqrtRatioAtTick,
  nearestUsableTick,
  approxTickFromPrice,
  getLiquidityForAmount0,
  getLiquidityForAmount1,
  encodeSqrtRatioX96,
} from './v4math'
import { Q96 } from './v4math'
import { encodePath } from './v3route'
import { positionManagerAbi } from '../abi/v4posm'
import { ZERO_HOOK, ACTION_MINT_POSITION, ACTION_SETTLE_PAIR } from '../config/launchV4'

// Universal Router: recipient sentinel meaning "the caller of execute" (here, the factory).
export const UR_MSG_SENDER: Address = '0x0000000000000000000000000000000000000001'

export interface SeedParams {
  token: Address
  paired: Address
  pairedDecimals: number
  startPricePerTokenInPaired: number
  seedAmountWei: bigint
  fee: number
  tickSpacing: number
  owner: Address
  deadline: bigint
}

export interface SeedPlan {
  poolKey: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address }
  sqrtPriceX96: bigint
  tickLower: number
  tickUpper: number
  liquidity: bigint
  amount0Max: bigint
  amount1Max: bigint
  tIsCurrency0: boolean
  initCalldata: `0x${string}`
  modifyCalldata: `0x${string}`
}

// One-sided range width in ticks (~400x span for a fair-launch curve).
const RANGE_TICKS = 60000

export function planSeed(p: SeedParams): SeedPlan {
  const tIsCurrency0 = p.token.toLowerCase() < p.paired.toLowerCase()
  const currency0 = (tIsCurrency0 ? p.token : p.paired) as Address
  const currency1 = (tIsCurrency0 ? p.paired : p.token) as Address
  const decT = 18
  const decP = p.pairedDecimals

  // human price of currency1 per currency0
  const humanPrice = tIsCurrency0 ? p.startPricePerTokenInPaired : 1 / p.startPricePerTokenInPaired
  const dec0 = tIsCurrency0 ? decT : decP
  const dec1 = tIsCurrency0 ? decP : decT

  // sqrtPriceX96 from raw unit amounts (handles differing decimals)
  const amount0 = 10n ** BigInt(dec0)
  const amount1 = (BigInt(Math.round(humanPrice * 1e12)) * 10n ** BigInt(dec1)) / 10n ** 12n
  const sqrtPriceX96 = encodeSqrtRatioX96(amount1 === 0n ? 1n : amount1, amount0)

  const rawPrice = humanPrice * 10 ** (dec1 - dec0)
  const currentTick = approxTickFromPrice(rawPrice)

  let tickLower: number
  let tickUpper: number
  if (tIsCurrency0) {
    let base = nearestUsableTick(currentTick, p.tickSpacing)
    while (base <= currentTick + p.tickSpacing) base += p.tickSpacing
    tickLower = base
    tickUpper = base + RANGE_TICKS
  } else {
    let base = nearestUsableTick(currentTick, p.tickSpacing)
    while (base >= currentTick - p.tickSpacing) base -= p.tickSpacing
    tickUpper = base
    tickLower = base - RANGE_TICKS
  }

  const sqrtLower = getSqrtRatioAtTick(tickLower)
  const sqrtUpper = getSqrtRatioAtTick(tickUpper)

  let liquidity: bigint
  let amount0Max: bigint
  let amount1Max: bigint
  if (tIsCurrency0) {
    liquidity = getLiquidityForAmount0(sqrtLower, sqrtUpper, p.seedAmountWei)
    amount0Max = p.seedAmountWei
    amount1Max = 0n
  } else {
    liquidity = getLiquidityForAmount1(sqrtLower, sqrtUpper, p.seedAmountWei)
    amount1Max = p.seedAmountWei
    amount0Max = 0n
  }

  const poolKey = { currency0, currency1, fee: p.fee, tickSpacing: p.tickSpacing, hooks: ZERO_HOOK }

  const mintParams = encodeAbiParameters(
    [
      {
        type: 'tuple',
        components: [
          { name: 'currency0', type: 'address' },
          { name: 'currency1', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'tickSpacing', type: 'int24' },
          { name: 'hooks', type: 'address' },
        ],
      },
      { type: 'int24' },
      { type: 'int24' },
      { type: 'uint256' },
      { type: 'uint128' },
      { type: 'uint128' },
      { type: 'address' },
      { type: 'bytes' },
    ],
    [poolKey, tickLower, tickUpper, liquidity, amount0Max, amount1Max, p.owner, '0x'],
  )

  const settleParams = encodeAbiParameters([{ type: 'address' }, { type: 'address' }], [currency0, currency1])

  const actions = ('0x'
    + ACTION_MINT_POSITION.toString(16).padStart(2, '0')
    + ACTION_SETTLE_PAIR.toString(16).padStart(2, '0')) as `0x${string}`

  const unlockData = encodeAbiParameters(
    [{ type: 'bytes' }, { type: 'bytes[]' }],
    [actions, [mintParams, settleParams]],
  )

  const initCalldata = encodeFunctionData({ abi: positionManagerAbi, functionName: 'initializePool', args: [poolKey, sqrtPriceX96] })
  const modifyCalldata = encodeFunctionData({ abi: positionManagerAbi, functionName: 'modifyLiquidities', args: [unlockData, p.deadline] })

  return { poolKey, sqrtPriceX96, tickLower, tickUpper, liquidity, amount0Max, amount1Max, tIsCurrency0, initCalldata, modifyCalldata }
}

// Estimate the launch: starting FDV (= market cap) and the FDV after the dev's own initial buy
// pushes the price up. Uses the same one-sided seed math the contract runs, in a representative
// orientation (token = currency0, price rises when bought), so the number tracks reality closely.
export function previewLaunch(p: {
  supply: number
  pairedDecimals: number
  startPriceUsdPerToken: number
  pairedUsd: number
  devBuyPaired: number
  tickSpacing: number
}): { startFdv: number; postBuyFdv: number; devBuyTokens: number; startPriceInPaired: number } {
  const startFdv = p.startPriceUsdPerToken * p.supply
  const startPriceInPaired = p.pairedUsd > 0 ? p.startPriceUsdPerToken / p.pairedUsd : 0
  const fallback = { startFdv, postBuyFdv: startFdv, devBuyTokens: 0, startPriceInPaired }
  if (!(startPriceInPaired > 0) || !(p.supply > 0)) return fallback

  const dec0 = 18
  const dec1 = p.pairedDecimals
  const humanPrice = startPriceInPaired // currency1 (paired) per currency0 (token)
  const rawPrice = humanPrice * 10 ** (dec1 - dec0)
  const currentTick = approxTickFromPrice(rawPrice)
  let base = nearestUsableTick(currentTick, p.tickSpacing)
  while (base <= currentTick + p.tickSpacing) base += p.tickSpacing
  const tickLower = base
  const tickUpper = base + RANGE_TICKS
  const sqrtLower = getSqrtRatioAtTick(tickLower)
  const sqrtUpper = getSqrtRatioAtTick(tickUpper)

  const seedWei = BigInt(Math.round(p.supply)) * 10n ** 18n
  const liquidity = getLiquidityForAmount0(sqrtLower, sqrtUpper, seedWei)
  if (liquidity <= 0n) return fallback

  const devRaw = p.devBuyPaired > 0 ? BigInt(Math.round(p.devBuyPaired * 10 ** dec1)) : 0n
  if (devRaw <= 0n) return fallback

  let newSqrt = sqrtLower + (devRaw * Q96) / liquidity
  if (newSqrt > sqrtUpper) newSqrt = sqrtUpper

  const rNew = Number(newSqrt) / Number(Q96)
  const humanNew = rNew * rNew * 10 ** (dec0 - dec1) // paired per token after buy
  const postBuyFdv = humanNew * p.pairedUsd * p.supply

  const boughtRaw = (liquidity * (newSqrt - sqrtLower) * Q96) / (sqrtLower * newSqrt)
  const devBuyTokens = Number(boughtRaw) / 1e18

  return { startFdv, postBuyFdv, devBuyTokens, startPriceInPaired }
}

// Universal Router V3_SWAP_EXACT_IN pre-route: convert the dev's pay asset into the paired stock,
// sending the output back to the factory (UR_MSG_SENDER). The factory then buys the new token with
// its full paired-stock balance. Empty route (paying with the paired asset itself) needs no pre-route.
export function buildPreRoute(p: { tokens: Address[]; fees: number[]; amountIn: bigint }): { commands: `0x${string}`; inputs: `0x${string}`[] } {
  const path = encodePath(p.tokens, p.fees)
  const input = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'bytes' }, { type: 'bool' }],
    [UR_MSG_SENDER, p.amountIn, 0n, path, true],
  )
  return { commands: '0x00', inputs: [input] } // V3_SWAP_EXACT_IN
}
