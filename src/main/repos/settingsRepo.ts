import type { AppSettings } from '@shared/types'
import { ValidationError } from '@shared/validation'
import type { Db } from '../db/db'

type SettingKey = keyof AppSettings

export const DEFAULT_SETTINGS: AppSettings = { language: 'en', theme: 'system' }

const ALLOWED: { [K in SettingKey]: readonly AppSettings[K][] } = {
  language: ['en', 'ar'],
  theme: ['system', 'light', 'dark']
}

const KEYS = Object.keys(ALLOWED) as SettingKey[]

function isAllowed<K extends SettingKey>(key: K, value: unknown): value is AppSettings[K] {
  return (ALLOWED[key] as readonly unknown[]).includes(value)
}

function validatedEntries(patch: unknown): [SettingKey, string][] {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new ValidationError('Settings must be an object')
  }
  const values = patch as Record<string, unknown>
  return KEYS.flatMap((key): [SettingKey, string][] => {
    const value = values[key]
    if (value === undefined) return []
    if (!isAllowed(key, value)) throw new ValidationError(`Invalid ${key} setting`)
    return [[key, value]]
  })
}

export class SettingsRepo {
  private readonly defaults: AppSettings

  constructor(
    private readonly db: Db,
    defaults: AppSettings = DEFAULT_SETTINGS
  ) {
    this.defaults = { ...defaults }
  }

  get(): AppSettings {
    return { language: this.read('language'), theme: this.read('theme') }
  }

  set(patch: Partial<AppSettings>): AppSettings {
    const entries = validatedEntries(patch)
    this.db.transaction(() => {
      for (const [key, value] of entries) {
        this.db.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          key,
          value
        )
      }
    })
    return this.get()
  }

  private read<K extends SettingKey>(key: K): AppSettings[K] {
    const row = this.db.get<{ value: unknown }>('SELECT value FROM settings WHERE key = ?', key)
    const value = row?.value
    return isAllowed(key, value) ? value : this.defaults[key]
  }
}
