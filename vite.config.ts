import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', '@tanstack/react-query'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      '@tanstack/react-query',
      '@tanstack/react-query-persist-client',
      '@tanstack/query-sync-storage-persister',
    ],
  },
  server: {
    port: Number(process.env.PORT) || 5173,
    watch: {
      // Don't watch deploy/hosting archives dropped in the project root — a locked .zip
      // (open/being written) throws EBUSY in chokidar and crashes the dev server.
      ignored: ['**/*.zip'],
    },
  },
})
