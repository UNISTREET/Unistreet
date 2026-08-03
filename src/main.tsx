import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { WagmiProvider } from 'wagmi'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { wagmiConfig } from './lib/wagmi'
import { queryClient, persister } from './lib/queryClient'
import { ToastProvider } from './components/Toaster'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: 1000 * 60 * 60 * 24,
          dehydrateOptions: {
            // Never persist the launches query — each entry carries an on-chain data-URI logo, and
            // caching every community launch would bloat localStorage past quota. It refetches on load.
            shouldDehydrateQuery: (query) => query.state.status === 'success' && query.queryKey[0] !== 'launches',
          },
        }}
      >
        <ToastProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ToastProvider>
      </PersistQueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
)
