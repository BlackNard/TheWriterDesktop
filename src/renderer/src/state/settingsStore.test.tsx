import { WriterError } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { applyLanguage } from '../i18n'
import { fakeApi } from '../testApi'
import { useSettingsStore } from './settingsStore'

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  useSettingsStore.setState({ settings: null })
})

afterEach(() => {
  applyLanguage('en')
})

describe('settings store', () => {
  it('stores loaded settings and applies language and theme', async () => {
    api.settings.get.mockResolvedValue({ language: 'ar', theme: 'dark' })
    await useSettingsStore.getState().load()
    expect(useSettingsStore.getState().settings).toEqual({ language: 'ar', theme: 'dark' })
    expect(document.documentElement).toHaveAttribute('lang', 'ar')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })

  it('persists an update and applies it', async () => {
    await useSettingsStore.getState().load()
    await useSettingsStore.getState().update({ language: 'ar' })
    expect(api.settings.set).toHaveBeenCalledWith({ language: 'ar' })
    expect(useSettingsStore.getState().settings?.language).toBe('ar')
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })

  it('keeps the previous settings and rethrows when saving fails', async () => {
    await useSettingsStore.getState().load()
    const failure = new WriterError('internal', 'nope')
    api.settings.set.mockRejectedValue(failure)
    await expect(useSettingsStore.getState().update({ language: 'ar' })).rejects.toBe(failure)
    expect(useSettingsStore.getState().settings).toEqual({ language: 'en', theme: 'system' })
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  })
})
