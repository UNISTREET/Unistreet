import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

export interface ToastInput {
  kind: 'success' | 'error'
  title: string
  body?: string
  link?: { href: string; label: string }
}

interface Toast extends ToastInput {
  id: number
}

const ToastCtx = createContext<{ push: (t: ToastInput) => void }>({ push: () => {} })

export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((t: ToastInput) => {
    const id = Date.now() + Math.random()
    setToasts((s) => [...s.slice(-3), { ...t, id }])
    setTimeout(() => setToasts((s) => s.filter((x) => x.id !== id)), 8000)
  }, [])

  const dismiss = (id: number) => setToasts((s) => s.filter((x) => x.id !== id))

  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[200] flex flex-col gap-2 w-[min(92vw,360px)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`panel p-4 shadow-glow border ${
              t.kind === 'success' ? 'border-hood-green/60' : 'border-hood-red/60'
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`font-mono text-lg leading-none mt-0.5 ${
                  t.kind === 'success' ? 'text-hood-accent' : 'text-hood-red'
                }`}
              >
                {t.kind === 'success' ? '✓' : '✗'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-sm">{t.title}</div>
                {t.body && <div className="text-xs text-hood-dim mt-0.5 break-words">{t.body}</div>}
                {t.link && (
                  <a
                    href={t.link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="terminal-chip hover:text-hood-accent inline-block mt-1.5"
                  >
                    {t.link.label} ↗
                  </a>
                )}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                className="font-mono text-hood-faint hover:text-hood-ink text-xs"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
