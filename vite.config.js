import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // three.js alone is ~520 kB minified (~135 kB gzip). It's isolated in
    // its own lazily-loaded chunk, so the default 500 kB warning is noise.
    chunkSizeWarningLimit: 600,
  },
})
