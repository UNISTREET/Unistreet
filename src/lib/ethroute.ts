import { encodeAbiParameters, encodePacked, type Address, type PublicClient } from 'viem'
import { V3_FACTORY, V3_FEE_TIERS } from '../config/uniswapEth'
import { USDC, WETH } from '../config/ondo'
import { poolKeyFor } from './pool'

export const ADDRESS_THIS: Address = '0x0000000000000000000000000000000000000002'
const QUOTER: Address = '0x61fFE014bA17989E743c5F6cB21bF9697530B21e'
const ZERO = '0x0000000000000000000000000000000000000000'

const factoryAbi = [{ type: 'function', name: 'getPool', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'uint24' }], outputs: [{ type: 'address' }] }] as const
const poolAbi = [{ type: 'function', name: 'liquidity', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint128' }] }] as const
const quoterAbi = [{ type: 'function', name: 'quoteExactInput', stateMutability: 'view', inputs: [{ type: 'bytes' }, { type: 'uint256' }], outputs: [{ type: 'uint256' }, { type: 'uint160[]' }, { type: 'uint32[]' }, { type: 'uint256' }] }] as const

// Deepest v3 fee tier with real liquidity (skip empty pools that would revert a route).
export async function bestFee(pc: PublicClient, a: Address, b: Address): Promise<number | null> {
  let best: { fee: number; liq: bigint } | null = null
  for (const fee of V3_FEE_TIERS) {
    try {
      const pool = (await pc.readContract({ address: V3_FACTORY, abi: factoryAbi, functionName: 'getPool', args: [a, b, fee] })) as Address
      if (!pool || pool.toLowerCase() === ZERO) continue
      const liq = (await pc.readContract({ address: pool, abi: poolAbi, functionName: 'liquidity' })) as bigint
      if (liq > 0n && (!best || liq > best.liq)) best = { fee, liq }
    } catch { /* ignore */ }
  }
  return best ? best.fee : null
}

export async function findV3Route(pc: PublicClient, from: Address, to: Address): Promise<{ tokens: Address[]; fees: number[] } | null> {
  if (from.toLowerCase() === to.toLowerCase()) return { tokens: [from], fees: [] }
  const direct = await bestFee(pc, from, to)
  if (direct) return { tokens: [from, to], fees: [direct] }
  const usdc = USDC.address
  if (from.toLowerCase() !== usdc.toLowerCase() && to.toLowerCase() !== usdc.toLowerCase()) {
    const f1 = await bestFee(pc, from, usdc)
    const f2 = await bestFee(pc, usdc, to)
    if (f1 && f2) return { tokens: [from, usdc, to], fees: [f1, f2] }
  }
  return null
}

export function packPath(tokens: Address[], fees: number[]): `0x${string}` {
  const types: string[] = []
  const vals: (Address | number)[] = []
  for (let i = 0; i < tokens.length; i++) {
    types.push('address')
    vals.push(tokens[i])
    if (i < fees.length) {
      types.push('uint24')
      vals.push(fees[i])
    }
  }
  return encodePacked(types, vals)
}

export async function quoteV3(pc: PublicClient, path: `0x${string}`, amountIn: bigint): Promise<bigint> {
  const r = (await pc.readContract({ address: QUOTER, abi: quoterAbi, functionName: 'quoteExactInput', args: [path, amountIn] })) as readonly [bigint, unknown, unknown, unknown]
  return r[0]
}

// Single Universal Router execute to buy `token` with native ETH via `paired`.
// paired == WETH: WRAP + V4. Otherwise: WRAP + V3(WETH->paired) + V4 + SWEEP(leftover paired -> user).
export function buildEthBuy(p: {
  token: Address
  paired: Address
  path?: `0x${string}`
  ethIn: bigint
  v4In: bigint
  minOut: bigint
  user: Address
}): { commands: `0x${string}`; inputs: `0x${string}`[] } {
  const key = poolKeyFor(p.token, p.paired)
  const zeroForOne = p.paired.toLowerCase() === key.currency0.toLowerCase()
  const wrapIn = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [ADDRESS_THIS, p.ethIn])
  const swapP = encodeAbiParameters(
    [
      {
        type: 'tuple',
        components: [
          { name: 'poolKey', type: 'tuple', components: [{ name: 'currency0', type: 'address' }, { name: 'currency1', type: 'address' }, { name: 'fee', type: 'uint24' }, { name: 'tickSpacing', type: 'int24' }, { name: 'hooks', type: 'address' }] },
          { name: 'zeroForOne', type: 'bool' },
          { name: 'amountIn', type: 'uint128' },
          { name: 'amountOutMinimum', type: 'uint128' },
          { name: 'hookData', type: 'bytes' },
        ],
      },
    ],
    [{ poolKey: key, zeroForOne, amountIn: p.v4In, amountOutMinimum: p.minOut, hookData: '0x' }],
  )
  // SETTLE (0x0b) payerIsUser=false => pay `paired` from the router's own balance (wrapped ETH / v3 output)
  const settleP = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'bool' }], [p.paired, p.v4In, false])
  const takeP = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [p.token, 0n])
  const v4Input = encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], ['0x060b0f', [swapP, settleP, takeP]])

  if (p.paired.toLowerCase() === WETH.toLowerCase() || !p.path) {
    return { commands: '0x0b10', inputs: [wrapIn, v4Input] } // WRAP_ETH + V4_SWAP
  }
  const v3In = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'bytes' }, { type: 'bool' }], [ADDRESS_THIS, p.ethIn, 0n, p.path, false])
  const sweepIn = encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint256' }], [p.paired, p.user, 0n])
  return { commands: '0x0b001004', inputs: [wrapIn, v3In, v4Input, sweepIn] } // WRAP + V3 + V4 + SWEEP
}
