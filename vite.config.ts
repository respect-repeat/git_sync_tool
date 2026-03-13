import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'renderer',
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    watch: {
      ignored: ['**/history.json', '**/sync-zips/**', '**/.sync-bases/**'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
