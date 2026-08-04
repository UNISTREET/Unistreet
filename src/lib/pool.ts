import { encodeAbiParameters, keccak256, type Address, type PublicClient } from 'viem'
import { DEFAULT_FEE, DEFAULT_TICK_SPACING, ZERO_HOOK, V4_QUOTER } from '../config/launchV4'

export interface PoolKey {
  currency0: Address
  currency1: Address
  fee: number
  tickSpacing: number
  hooks: Address
}

export function poolKeyFor(token: Address, paired: Address): PoolKey {
  const tIsC0 = token.toLowerCase() < paired.toLowerCase()
  return {
    currency0: (tIsC0 ? token : paired) as Address,
    currency1: (tIsC0 ? paired : token) as Address,
    fee: DEFAULT_FEE,
    tickSpacing: DEFAULT_TICK_SPACING,
    hooks: ZERO_HOOK,
  }
}

export function poolIdFor(key: PoolKey): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'address' }, { type: 'uint24' }, { type: 'int24' }, { type: 'address' }],
      [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks],
    ),
  )
}

// token price denominated in the paired asset (human units), from a sqrtPriceX96.
export function tokenPriceInPaired(sqrtX96: bigint, token: Address, paired: Address, decToken: number, decPaired: number): number {
  const key = poolKeyFor(token, paired)
  const tIsC0 = key.currency0.toLowerCase() === token.toLowerCase()
  const dec0 = tIsC0 ? decToken : decPaired
  const dec1 = tIsC0 ? decPaired : decToken
  const sqrtP = Number(sqrtX96) / 2 ** 96
  const raw = sqrtP * sqrtP // currency1 per currency0 (raw)
  const human = raw * 10 ** (dec0 - dec1) // currency1 per currency0 (human)
  if (tIsC0) return human // paired per token
  return human === 0 ? 0 : 1 / human
}

// Single-range (constant-L) exact-in estimate — accurate while the swap stays in the current tick,
// which covers the small trades a token page sees. Returns human amountOut of `assetOut`.
export function quoteExactInSingle(p: {
  sqrtX96: bigint
  liquidity: bigint
  token: Address
  paired: Address
  decToken: number
  decPaired: number
  assetIn: Address
  amountInHuman: number
}): number {
  const key = poolKeyFor(p.token, p.paired)
  const zeroForOne = p.assetIn.toLowerCase() === key.currency0.toLowerCase()
  const inIsToken = p.assetIn.toLowerCase() === p.token.toLowerCase()
  const decIn = inIsToken ? p.decToken : p.decPaired
  const decOut = inIsToken ? p.decPaired : p.decToken

  const L = Number(p.liquidity)
  const sqrtP = Number(p.sqrtX96) / 2 ** 96
  if (!(L > 0) || !(sqrtP > 0) || !(p.amountInHuman > 0)) return 0
  const dxRaw = p.amountInHuman * 10 ** decIn

  let outRaw: number
  if (zeroForOne) {
    const sqrtNew = (L * sqrtP) / (L + dxRaw * sqrtP)
    outRaw = L * (sqrtP - sqrtNew) // currency1 out
  } else {
    const sqrtNew = sqrtP + dxRaw / L
    outRaw = L * (sqrtNew - sqrtP) / (sqrtP * sqrtNew) // currency0 out
  }
  if (!(outRaw > 0)) return 0
  return outRaw / 10 ** decOut
}

const v4QuoterAbi = [
  {
    type: 'function', name: 'quoteExactInputSingle', stateMutability: 'view',
    inputs: [{
      type: 'tuple',
      components: [
        { name: 'poolKey', type: 'tuple', components: [{ name: 'currency0', type: 'address' }, { name: 'currency1', type: 'address' }, { name: 'fee', type: 'uint24' }, { name: 'tickSpacing', type: 'int24' }, { name: 'hooks', type: 'address' }] },
        { name: 'zeroForOne', type: 'bool' },
        { name: 'exactAmount', type: 'uint128' },
        { name: 'hookData', type: 'bytes' },
      ],
    }],
    outputs: [{ name: 'amountOut', type: 'uint256' }, { name: 'gasEstimate', type: 'uint256' }],
  },
] as const

// Accurate exact-in quote via the on-chain V4 Quoter (real swap simulation — correct even for
// one-sided pools where a single-tick estimate would read 0). Returns raw amountOut of the output.
export async function quoteV4ExactIn(pc: PublicClient, token: Address, paired: Address, assetIn: Address, amountIn: bigint, poolKey?: PoolKey): Promise<bigint> {
  const key = poolKey ?? poolKeyFor(token, paired)
  const zeroForOne = assetIn.toLowerCase() === key.currency0.toLowerCase()
  const r = (await pc.readContract({
    address: V4_QUOTER, abi: v4QuoterAbi, functionName: 'quoteExactInputSingle',
    args: [{ poolKey: key, zeroForOne, exactAmount: amountIn, hookData: '0x' }],
  })) as readonly [bigint, bigint]
  return r[0]
}

// Universal Router V4_SWAP calldata: exact-in swap of assetIn -> assetOut on the pool, output to caller.
export function buildV4Swap(p: { token: Address; paired: Address; assetIn: Address; assetOut: Address; amountIn: bigint; minOut: bigint; poolKey?: PoolKey }): {
  commands: `0x${string}`
  inputs: `0x${string}`[]
} {
  const key = p.poolKey ?? poolKeyFor(p.token, p.paired)
  const zeroForOne = p.assetIn.toLowerCase() === key.currency0.toLowerCase()
  const swapParams = encodeAbiParameters(
    [
      {
        type: 'tuple',
        components: [
          {
            name: 'poolKey', type: 'tuple', components: [
              { name: 'currency0', type: 'address' }, { name: 'currency1', type: 'address' },
              { name: 'fee', type: 'uint24' }, { name: 'tickSpacing', type: 'int24' }, { name: 'hooks', type: 'address' }],
          },
          { name: 'zeroForOne', type: 'bool' },
          { name: 'amountIn', type: 'uint128' },
          { name: 'amountOutMinimum', type: 'uint128' },
          { name: 'hookData', type: 'bytes' },
        ],
      },
    ],
    [{ poolKey: key, zeroForOne, amountIn: p.amountIn, amountOutMinimum: p.minOut, hookData: '0x' }],
  )
  const settleParams = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [p.assetIn, p.amountIn])
  const takeParams = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [p.assetOut, 0n])
  const v4Input = encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], ['0x060c0f', [swapParams, settleParams, takeParams]])
  return { commands: '0x10', inputs: [v4Input] }
}
