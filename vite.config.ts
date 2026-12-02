import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    {
      // Stable public image URL for crawlers that cannot resolve Vite's hashed assets.
      name: 'fitpeso-share-image',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'fitpeso-share.jpg', source: readFileSync(fileURLToPath(new URL('./src/assets/root-home-personal.jpg', import.meta.url))) })
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
