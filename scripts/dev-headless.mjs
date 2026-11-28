import { spawn } from 'node:child_process'
import { join } from 'node:path'

const cli = join(import.meta.dirname, '..', 'node_modules', 'electron-vite', 'bin', 'electron-vite.js')

const child = spawn(process.execPath, [cli, 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, THEWRITER_HEADLESS: '1' }
})

child.on('exit', (code) => {
  process.exit(code ?? 1)
})
