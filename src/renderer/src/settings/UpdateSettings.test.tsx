import { WriterError } from '@shared/ipc'
import type { UpdateState } from '@shared/updates'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { applyLanguage, i18n } from '../i18n'
import en from '../i18n/en.json'
import { fakeApi } from '../testApi'
import { UpdateSettings } from './UpdateSettings'

const state = (patch: Partial<UpdateState> = {}): UpdateState => ({
  current: '1.0.0',
  status: 'idle',
  version: null,
  percent: 0,
  problem: null,
  ...patch
})

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  applyLanguage('en')
})

afterEach(cleanup)

function open(initial = state()) {
  api.updates.state.mockResolvedValue(initial)
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <UpdateSettings />
    </I18nextProvider>
  )
  return user
}

const button = (name: string) => screen.findByRole('button', { name })

describe('UpdateSettings', () => {
  it('shows the version and checks only when asked', async () => {
    open()
    expect(await screen.findByText('You have version 1.0.0.')).toBeInTheDocument()
    expect(api.updates.check).not.toHaveBeenCalled()
  })

  it('follows a check that was already running when the screen opened', async () => {
    open(state({ status: 'checking' }))
    expect(await screen.findByText(en.settings.updatesChecking)).toBeInTheDocument()
    api.updates.state.mockResolvedValue(state({ status: 'current' }))
    expect(
      await screen.findByText(en.settings.updatesCurrent, {}, { timeout: 2000 })
    ).toBeInTheDocument()
  })

  it('says when the app is current', async () => {
    const user = open()
    api.updates.check.mockResolvedValueOnce(state({ status: 'current' }))
    await user.click(await button(en.settings.updatesCheck))
    expect(await screen.findByText(en.settings.updatesCurrent)).toBeInTheDocument()
  })

  it('offers the download, follows it and then offers the install', async () => {
    const user = open()
    api.updates.check.mockResolvedValueOnce(state({ status: 'available', version: '1.1.0' }))
    await user.click(await button(en.settings.updatesCheck))
    expect(await screen.findByText('Version 1.1.0 is available.')).toBeInTheDocument()
    api.updates.download.mockResolvedValueOnce(
      state({ status: 'downloading', version: '1.1.0', percent: 40 })
    )
    api.updates.state.mockResolvedValue(state({ status: 'ready', version: '1.1.0' }))
    await user.click(await button(en.settings.updatesDownload))
    expect(screen.getByText('Downloading… 40%')).toBeInTheDocument()
    api.updates.install.mockResolvedValueOnce(state({ status: 'installing', version: '1.1.0' }))
    await user.click(await screen.findByRole('button', { name: en.settings.updatesInstall }, { timeout: 2000 }))
    expect(api.updates.install).toHaveBeenCalledOnce()
    expect(await screen.findByText(en.settings.updatesInstalling)).toBeInTheDocument()
  })

  it.each([
    ['check', 'idle', en.settings.updatesProblem.check],
    ['download', 'available', en.settings.updatesProblem.download],
    ['save', 'ready', en.settings.updatesProblem.save],
    ['backup', 'ready', en.settings.updatesProblem.backup],
    ['install', 'ready', en.settings.updatesProblem.install]
  ] as const)('explains a %s problem', async (problem, status, text) => {
    open(state({ problem, status, version: '1.1.0' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('says when this copy does not update itself', async () => {
    open(state({ status: 'unsupported' }))
    expect(await screen.findByText(en.settings.updatesUnsupported)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows a failure to reach the app', async () => {
    const user = open()
    api.updates.check.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await user.click(await button(en.settings.updatesCheck))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
  })
})
