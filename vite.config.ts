import react from '@vitejs/plugin-react'
import viteFastify from '@fastify/vite/plugin'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), viteFastify({ spa: true })],
  build: {
    outDir: 'dist/client',
    sourcemap: false,
  },
  environments: {
    client: {
      build: {
        outDir: 'dist/client',
      },
    },
  },
})
