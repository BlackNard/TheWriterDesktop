import { join } from 'node:path'

export interface DataPaths {
  root: string
  dbFile: string
  assetsDir: string
  backupsDir: string
}

export function resolveDataPaths(userDataDir: string): DataPaths {
  return {
    root: userDataDir,
    dbFile: join(userDataDir, 'library.db'),
    assetsDir: join(userDataDir, 'assets'),
    backupsDir: join(userDataDir, 'backups')
  }
}

export function getUserDataDir(electronUserData: string, env: NodeJS.ProcessEnv): string {
  return env.THEWRITER_USER_DATA || electronUserData
}
