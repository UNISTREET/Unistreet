// Robust eth_getLogs over a recent window for public RPCs: try one call, else walk sequential
// chunks — each with a hard timeout, skipping any that fail. Never hangs, never storms the RPC.

export function withTimeout<T>(p: Promise<T>, ms = 10_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('rpc timeout')), ms)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

// Retry a getLogs read a few times — free RPCs throttle with transient "no available upstreams"
// errors that clear on the next attempt. Returns null only after every attempt fails.
async function readWithRetry<T>(read: (from: bigint, to: bigint) => Promise<T[]>, from: bigint, to: bigint, tries = 4): Promise<T[] | null> {
  for (let i = 0; i < tries; i++) {
    try {
      return await withTimeout(read(from, to))
    } catch {
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 350 * (i + 1)))
    }
  }
  return null
}

// read(from, to) should perform a single getLogs for that range. Free RPCs cap getLogs ranges
// (drpc = 10k blocks), so when the window is larger than a chunk we go straight to sequential
// chunks instead of wasting a doomed full-range call. Each chunk has a hard timeout and failures
// are skipped, so one bad endpoint can never hang or empty the whole page.
export async function fetchLogsWindow<T>(
  latest: bigint,
  lookback: bigint,
  chunk: bigint,
  read: (from: bigint, to: bigint) => Promise<T[]>,
): Promise<T[]> {
  const from = latest > lookback ? latest - lookback : 0n
  if (latest - from <= chunk) {
    return (await readWithRetry(read, from, latest)) ?? []
  }
  const out: T[] = []
  for (let start = from; start <= latest; start += chunk + 1n) {
    const end = start + chunk > latest ? latest : start + chunk
    const part = await readWithRetry(read, start, end)
    if (part) out.push(...part)
  }
  return out
}
