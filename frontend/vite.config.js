import react from '@vitejs/plugin-react'
import process from 'node:process'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: process.env.LEDGERLOCK_API_URL || 'https://ledgerlock-d5mj.onrender.com',
        changeOrigin: true,
      },
    },
  },
})
