import { encodePacked, type Address } from 'viem'

export const WETH: Address = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
export const WETH_USDC_FEE = 500
export const ADDRESS_THIS: Address = '0x0000000000000000000000000000000000000002'

export function encodePath(tokens: Address[], fees: number[]): `0x${string}` {
  const types: string[] = []
  const values: (Address | number)[] = []
  for (let i = 0; i < tokens.length; i++) {
    types.push('address')
    values.push(tokens[i])
    if (i < fees.length) {
      types.push('uint24')
      values.push(fees[i])
    }
  }
  return encodePacked(types, values)
}
