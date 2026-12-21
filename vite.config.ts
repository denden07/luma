import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

const staticImageBase = process.env.VITE_R2_STATIC_BASE_URL

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), basicSsl()],
  build: {
    assetsInlineLimit: staticImageBase ? 0 : 4096,
  },
  experimental: {
    renderBuiltUrl(filename) {
      if (staticImageBase && /\.(?:png|jpe?g|webp|gif|svg|ico|avif|bmp|tiff?)$/i.test(filename)) {
        return `${staticImageBase}/${filename}`
      }
    },
  },
  server: {
    host: '0.0.0.0', // Listen on all network interfaces for mobile access
    port: 5173,
    https: {},
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})
