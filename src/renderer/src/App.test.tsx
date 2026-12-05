import { WriterError } from '@shared/ipc'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from './api'
import { App } from './App'
import { applyLanguage } from './i18n'
import ar from './i18n/ar.json'
import en from './i18n/en.json'
import { useSettingsStore } from './state/settingsStore'
import { fakeApi } from './testApi'

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  useSettingsStore.setState({ settings: null })
})

afterEach(() => {
  applyLanguage('en')
})

describe('App', () => {
  it('loads the settings and shows the library', async () => {
    api.settings.get.mockResolvedValue({ language: 'ar', theme: 'light' })
    render(<App />)
    expect(await screen.findByRole('heading', { name: ar.library.title })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })

  it('watches for a running sprint', async () => {
    render(<App />)
    await screen.findByRole('heading', { name: en.library.title })
    await waitFor(() => expect(api.sprints.current).toHaveBeenCalled())
  })

  it('shows a translated error without the raw message and can retry', async () => {
    api.settings.get.mockRejectedValueOnce(new WriterError('internal', 'SQLITE_IOERR secret'))
    render(<App />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(en.app.settingsFailed)
    expect(alert).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE_IOERR')
    expect(await screen.findByRole('heading', { name: en.library.title })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: en.common.retry }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(api.settings.get).toHaveBeenCalledTimes(2)
  })
})
