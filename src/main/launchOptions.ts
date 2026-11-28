import { dirname, join, resolve } from 'node:path'
import { getUserDataDir } from './paths'

type Environment = Record<string, string | undefined>

const DEVELOPMENT_FOLDER = 'TheWriter-dev'

export function isHeadless(env: Environment): boolean {
  return env.THEWRITER_HEADLESS === '1'
}

export function getUserDataOverride(env: Environment): string | null {
  const folder = getUserDataDir('', env)
  return folder ? resolve(folder) : null
}

export function getUserDataFolder(
  env: Environment,
  packaged: boolean,
  defaultFolder: () => string
): string | null {
  const override = getUserDataOverride(env)
  if (override || packaged) return override
  return join(dirname(defaultFolder()), DEVELOPMENT_FOLDER)
}
