import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const staticImageBase = process.env.VITE_R2_STATIC_BASE_URL
const publicImageUrl = (filename: string) => {
  const hash = createHash('sha256').update(readFileSync(resolve('public', filename))).digest('hex')
  return `${staticImageBase}/public/${hash}/${filename}`
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), basicSsl()],
  define: {
    'import.meta.env.VITE_R2_DEFAULT_SHARE_IMAGE_URL': JSON.stringify(
      staticImageBase ? publicImageUrl('invitation-share-default.jpg') : '',
    ),
  },
  build: {
    assetsInlineLimit: staticImageBase ? 0 : 4096,
  },
  experimental: {
    renderBuiltUrl(filename, { type }) {
      if (staticImageBase && /\.(?:png|jpe?g|webp|gif|svg|ico|avif|bmp|tiff?)$/i.test(filename)) {
        return type === 'public' ? publicImageUrl(filename) : `${staticImageBase}/${filename}`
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
