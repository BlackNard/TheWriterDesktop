import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getUserDataDir, resolveDataPaths } from './paths'

describe('resolveDataPaths', () => {
  it('puts the database, assets and backups under the user data folder', () => {
    const root = 'C:/Users/x/AppData/Roaming/TheWriter'
    expect(resolveDataPaths(root)).toEqual({
      root,
      dbFile: join(root, 'library.db'),
      assetsDir: join(root, 'assets'),
      backupsDir: join(root, 'backups')
    })
  })
})

describe('getUserDataDir', () => {
  it('prefers the override variable', () => {
    expect(getUserDataDir('a', { THEWRITER_USER_DATA: 'b' })).toBe('b')
  })

  it.each([{}, { THEWRITER_USER_DATA: undefined }, { THEWRITER_USER_DATA: '' }])(
    'uses the Electron folder for %j',
    (env) => {
      expect(getUserDataDir('a', env)).toBe('a')
    }
  )
})
