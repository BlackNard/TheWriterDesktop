import { resolve } from 'node:path'
import { getUserDataDir } from './paths'

type Environment = Record<string, string | undefined>

export function isHeadless(env: Environment): boolean {
  return env.THEWRITER_HEADLESS === '1'
}

export function getUserDataOverride(env: Environment): string | null {
  const folder = getUserDataDir('', env)
  return folder ? resolve(folder) : null
}
