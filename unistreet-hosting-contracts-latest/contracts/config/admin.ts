import type { Address } from 'viem'

export const ADMIN_PATH: string = import.meta.env.VITE_ADMIN_PATH || '/admin'

// Only this wallet may see or control the admin page. Env override for a different deployment.
export const ADMIN_WALLET = ((import.meta.env.VITE_ADMIN_WALLET as string) || '0xfF7fB7dd56a86727f7c67C4b2b7C6F536F98a0f4').toLowerCase() as Address

export function isAdminWallet(address?: string): boolean {
  return Boolean(address && address.toLowerCase() === ADMIN_WALLET)
}
