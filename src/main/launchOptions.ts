import { resolve } from 'node:path'

type Environment = Record<string, string | undefined>

export function isHeadless(env: Environment): boolean {
  return env.THEWRITER_HEADLESS === '1'
}

export function getUserDataOverride(env: Environment): string | null {
  return env.THEWRITER_USER_DATA ? resolve(env.THEWRITER_USER_DATA) : null
}
