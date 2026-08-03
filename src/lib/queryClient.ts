import { QueryClient } from '@tanstack/react-query'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 1000 * 60 * 60 * 24,
      refetchOnWindowFocus: true,
      retry: 2,
    },
  },
})

const replacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? { $bigint: value.toString() } : value

const reviver = (_key: string, value: unknown) =>
  value && typeof value === 'object' && typeof (value as { $bigint?: string }).$bigint === 'string'
    ? BigInt((value as { $bigint: string }).$bigint)
    : value

export const persister = createSyncStoragePersister({
  storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  key: 'rstock:query-cache',
  throttleTime: 1000,
  serialize: (client) => JSON.stringify(client, replacer),
  deserialize: (cached) => JSON.parse(cached, reviver),
})
