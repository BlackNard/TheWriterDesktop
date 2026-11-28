import type { AppSettings } from '@shared/types'
import { ValidationError } from '@shared/validation'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto } from '../db/testDatabase'
import { SettingsRepo } from './settingsRepo'

let db: Db
let dispose: () => void

beforeEach(async () => {
  ;({ db, dispose } = await createTestDatabase())
})

afterEach(() => dispose())

const arabicDark: AppSettings = { language: 'ar', theme: 'dark' }

function storedRows(): unknown[] {
  return db.all('SELECT key, value FROM settings ORDER BY key').map((row) => ({ ...(row as object) }))
}

describe('SettingsRepo get', () => {
  it('defaults to English and the system theme', () => {
    expect(new SettingsRepo(db).get()).toEqual({ language: 'en', theme: 'system' })
  })

  it('uses the defaults it was given', () => {
    expect(new SettingsRepo(db, arabicDark).get()).toEqual(arabicDark)
  })

  it('does not write the defaults', () => {
    new SettingsRepo(db, arabicDark).get()
    expect(storedRows()).toEqual([])
  })

  it('prefers stored values over the defaults', () => {
    new SettingsRepo(db).set({ language: 'en', theme: 'light' })
    expect(new SettingsRepo(db, arabicDark).get()).toEqual({ language: 'en', theme: 'light' })
  })

  it('cannot be changed through a returned object or the given defaults', () => {
    const defaults: AppSettings = { language: 'en', theme: 'system' }
    const settings = new SettingsRepo(db, defaults)
    defaults.language = 'ar'
    settings.get().theme = 'dark'
    expect(settings.get()).toEqual({ language: 'en', theme: 'system' })
  })

  it.each<[string, string | Uint8Array]>([
    ['an unsupported value', 'fr'],
    ['an empty value', ''],
    ['a quoted value', '"ar"'],
    ['binary data', new Uint8Array([0, 255])]
  ])('falls back to the default for %s without touching other settings', (_label, value) => {
    db.run('INSERT INTO settings (key, value) VALUES (?, ?)', 'language', value)
    db.run('INSERT INTO settings (key, value) VALUES (?, ?)', 'theme', 'dark')
    expect(new SettingsRepo(db).get()).toEqual({ language: 'en', theme: 'dark' })
  })

  it('falls back to the given default for an invalid theme', () => {
    db.run('INSERT INTO settings (key, value) VALUES (?, ?)', 'theme', 'neon')
    expect(new SettingsRepo(db, arabicDark).get()).toEqual(arabicDark)
  })

  it('replaces an invalid stored value on the next set', () => {
    db.run('INSERT INTO settings (key, value) VALUES (?, ?)', 'language', 'fr')
    expect(new SettingsRepo(db).set({ language: 'ar' }).language).toBe('ar')
  })
})

describe('SettingsRepo set', () => {
  it('persists across a new SettingsRepo', () => {
    new SettingsRepo(db).set({ language: 'ar' })
    expect(new SettingsRepo(db).get()).toEqual({ language: 'ar', theme: 'system' })
  })

  it('returns the merged settings and keeps what was not patched', () => {
    const settings = new SettingsRepo(db)
    settings.set({ language: 'ar' })
    expect(settings.set({ theme: 'dark' })).toEqual(arabicDark)
    expect(settings.set({ theme: 'light' })).toEqual({ language: 'ar', theme: 'light' })
  })

  it('ignores undefined and unknown entries', () => {
    const patch = { language: undefined, theme: 'dark', font: 'serif' } as Partial<AppSettings>
    expect(new SettingsRepo(db).set(patch)).toEqual({ language: 'en', theme: 'dark' })
    expect(storedRows()).toEqual([{ key: 'theme', value: 'dark' }])
  })

  it.each<[string, unknown]>([
    ['an unknown theme', { theme: 'neon' }],
    ['an unknown language', { language: 'fr' }],
    ['a null value', { language: null }],
    ['a valid language beside an unknown theme', { language: 'ar', theme: 'neon' }],
    ['a valid theme beside an unknown language', { theme: 'dark', language: 'fr' }],
    ['null', null],
    ['text', 'ar'],
    ['a list', []]
  ])('rejects %s and writes nothing', (_label, patch) => {
    const settings = new SettingsRepo(db)
    expect(() => settings.set(patch as Partial<AppSettings>)).toThrow(ValidationError)
    expect(storedRows()).toEqual([])
  })

  it('writes nothing when one of the writes fails', () => {
    failInsertsInto(db, 'settings', "NEW.key = 'theme'")
    expect(() => new SettingsRepo(db).set(arabicDark)).toThrow('forced failure')
    expect(storedRows()).toEqual([])
  })
})
