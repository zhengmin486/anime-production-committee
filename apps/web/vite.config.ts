import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const cloudProxyTarget = process.env.VITE_CLOUD_PROXY_TARGET?.trim() || 'http://127.0.0.1:8080'

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': { target: cloudProxyTarget, changeOrigin: true },
      '/actuator': { target: cloudProxyTarget, changeOrigin: true },
    },
  },
  preview: {
    proxy: {
      '/api': { target: cloudProxyTarget, changeOrigin: true },
      '/actuator': { target: cloudProxyTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    clearMocks: true,
  },
})