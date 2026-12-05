import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(import.meta.dirname, 'src/shared')
    }
  },
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/main/**/*.test.{ts,tsx}',
            'src/preload/**/*.test.{ts,tsx}',
            'src/shared/**/*.test.{ts,tsx}',
            'src/renderer/src/**/*.node.test.ts',
            'e2e/**/*.test.ts'
          ]
        }
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['src/renderer/**/*.test.{ts,tsx}'],
          exclude: ['src/renderer/**/*.node.test.ts'],
          setupFiles: [resolve(import.meta.dirname, 'src/renderer/src/test-setup.ts')]
        }
      }
    ]
  }
})
