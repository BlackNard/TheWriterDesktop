import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import { buildMetaCsp } from './src/main/security'

const alias = {
  '@shared': resolve(__dirname, 'src/shared')
}

function cspMetaPlugin(): Plugin {
  return {
    name: 'thewriter:csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: buildMetaCsp() },
          injectTo: 'head-prepend'
        }
      ]
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias }
  },
  preload: {
    resolve: { alias },
    build: { externalizeDeps: false }
  },
  renderer: {
    resolve: { alias },
    build: { assetsInlineLimit: 0 },
    plugins: [react(), cspMetaPlugin()]
  }
})
