import { WriterError } from '@shared/ipc'
import type { BackupInfo, BackupResult } from '@shared/types'
import { act, cleanup, fireEvent, screen, waitFor, within, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, type ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { StartupWarnings } from '../components/StartupWarnings'
import { applyLanguage, i18n } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { resetSaves } from '../state/autosave'
import { useLibraryStore } from '../state/libraryStore'
import { flushPendingEdits } from '../state/flush'
import { useProjectsStore } from '../state/projectsStore'
import { useSettingsStore } from '../state/settingsStore'
import { useStartupStore } from '../state/startupStore'
import { useWriterStore } from '../state/writerStore'
import { fakeApi } from '../testApi'
import { applyTheme } from '../theme/theme'
import { held, openMenu } from '../workspace/testWorkspace'
import { LibraryScreen } from './LibraryScreen'
import { SettingsScreen } from './SettingsScreen'

const backups: BackupInfo[] = [
  {
    file: 'manual.db',
    kind: 'manual',
    createdAt: new Date(2026, 10, 27, 14, 35).toISOString(),
    sizeBytes: 2 * 1024 * 1024 + 512 * 1024
  },
  {
    file: 'premigrate.db',
    kind: 'premigrate',
    createdAt: new Date(2026, 10, 26, 9, 5).toISOString(),
    sizeBytes: 300 * 1024
  },
  {
    file: 'daily.db',
    kind: 'daily',
    createdAt: new Date(2026, 10, 25).toISOString(),
    sizeBytes: 512
  }
]

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  useSettingsStore.setState({ settings: { language: 'en', theme: 'system' } })
  useStartupStore.setState({ count: null })
  useProjectsStore.setState({ projects: [], loaded: false })
  useWriterStore.setState({ writer: null })
})

afterEach(() => {
  resetSaves()
  applyLanguage('en')
  applyTheme('light')
})

function show(element: ReactNode, path = '/settings') {
  const user = userEvent.setup()
  const view = render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>
    </I18nextProvider>
  )
  return { user, ...view }
}

const openSettings = () => show(<SettingsScreen />)
const button = (name: string) => screen.getByRole('button', { name })
const select = (name: string) => screen.getByRole('combobox', { name })
const rows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    )

describe('SettingsScreen', () => {
  it('offers the two languages by their own names and three themes', () => {
    openSettings()
    expect(
      within(select(en.settings.language))
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['English', 'العربية'])
    expect(
      within(select(en.settings.theme))
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual([en.settings.themeSystem, en.settings.themeLight, en.settings.themeDark])
  })

  it('switches to Arabic and right to left', async () => {
    const { user } = openSettings()
    await user.selectOptions(select(en.settings.language), 'ar')
    expect(api.settings.set).toHaveBeenCalledWith({ language: 'ar' })
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'))
    expect(screen.getByRole('heading', { level: 1, name: ar.settings.title })).toBeInTheDocument()
    expect(select(ar.settings.language)).toHaveValue('ar')
  })

  it('changes the theme', async () => {
    const { user } = openSettings()
    await user.selectOptions(select(en.settings.theme), 'dark')
    expect(api.settings.set).toHaveBeenCalledWith({ theme: 'dark' })
    await waitFor(() =>
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    )
    expect(select(en.settings.theme)).toHaveValue('dark')
  })

  it('disables a setting while it is saved, then reports a failure without the raw text', async () => {
    const saving = held<never>()
    api.settings.set.mockReturnValueOnce(saving.promise)
    const { user } = openSettings()
    await user.selectOptions(select(en.settings.theme), 'dark')
    expect(select(en.settings.theme)).toBeDisabled()
    await act(async () => saving.fail(new WriterError('internal', 'SQLITE secret')))
    expect(select(en.settings.theme)).toBeEnabled()
    expect(select(en.settings.theme)).toHaveValue('system')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(en.settings.saveFailed)
    expect(alert).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
  })

  it('cannot change settings that have not loaded', () => {
    useSettingsStore.setState({ settings: null })
    openSettings()
    expect(select(en.settings.language)).toBeDisabled()
    expect(select(en.settings.theme)).toBeDisabled()
  })

  it('links back to the library', async () => {
    const { user } = show(
      <Routes>
        <Route path="/" element={<p>library page</p>} />
        <Route path="/settings" element={<SettingsScreen />} />
      </Routes>
    )
    await user.click(screen.getByRole('link', { name: en.library.title }))
    expect(screen.getByText('library page')).toBeInTheDocument()
  })
})

describe('the writer', () => {
  const s = en.settings
  const name = () => screen.getByRole('textbox', { name: s.name })
  const goal = () => screen.getByRole('textbox', { name: s.dailyGoal })
  const ready = () => waitFor(() => expect(name()).toBeEnabled())

  async function open(prepare?: () => void) {
    prepare?.()
    const { user } = show(<SettingsScreen />)
    await ready()
    return user
  }

  it('shows what is stored', async () => {
    await open(() => api.library.greet({ name: 'Sara', dailyGoal: 1000 }))
    expect(name()).toHaveValue('Sara')
    expect(goal()).toHaveValue('1000')
  })

  it('saves the name and the goal on leaving the field', async () => {
    const user = await open()
    await user.type(name(), 'Sara')
    await user.type(goal(), '750')
    await user.tab()
    await waitFor(() => expect(api.library.setWriter).toHaveBeenCalledWith({ dailyGoal: 750 }))
    expect(api.library.setWriter).toHaveBeenCalledWith({ name: 'Sara' })
    expect((await api.library.writer()).dailyGoal).toBe(750)
  })

  it('saves what is typed when the app closes', async () => {
    const user = await open()
    await user.type(name(), 'Sara')
    await act(() => flushPendingEdits())
    expect(api.library.setWriter).toHaveBeenCalledWith({ name: 'Sara' })
  })

  it.each(['1,000', '200000', '12.5', '5x'])('never saves part of %s typed key by key', async (value) => {
    const user = await open(() => api.library.greet({ dailyGoal: 750 }))
    await user.clear(goal())
    await user.type(goal(), value)
    await act(() => flushPendingEdits())
    expect(api.library.setWriter).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(s.goalProblem)
  })

  it.each<[string, (user: Awaited<ReturnType<typeof open>>) => Promise<unknown>]>([
    ['Enter', (user) => user.keyboard('{Enter}')],
    ['closing the app', () => act(() => flushPendingEdits())],
    ['leaving the page', async () => cleanup()]
  ])('saves a finished goal on %s', async (_name, finish) => {
    const user = await open()
    await user.type(goal(), '1200')
    expect(api.library.setWriter).not.toHaveBeenCalled()
    await finish(user)
    await waitFor(() => expect(api.library.setWriter).toHaveBeenCalledTimes(1))
    expect(api.library.setWriter).toHaveBeenCalledWith({ dailyGoal: 1200 })
  })

  it('tells the library about a saved name', async () => {
    useLibraryStore.setState({ overview: await api.library.overview() })
    const user = await open()
    await user.type(name(), 'Sara')
    await user.tab()
    await waitFor(() => expect(useLibraryStore.getState().overview?.writer.name).toBe('Sara'))
    useLibraryStore.setState({ overview: null })
  })

  it('turns the goal off when it is emptied', async () => {
    const user = await open(() => api.library.greet({ dailyGoal: 1000 }))
    await user.clear(goal())
    await user.tab()
    await waitFor(() => expect(api.library.setWriter).toHaveBeenCalledWith({ dailyGoal: 0 }))
  })

  it.each(['abc', '12.5', '200000'])('does not save %s as a goal', async (value) => {
    const user = await open(() => api.library.greet({ dailyGoal: 1000 }))
    fireEvent.change(goal(), { target: { value } })
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent(s.goalProblem)
    expect(goal()).toHaveValue(value)
    expect(api.library.setWriter).not.toHaveBeenCalled()
  })

  it('reports a name that could not be saved without the raw text', async () => {
    const user = await open(() => {
      api.library.setWriter.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    })
    await user.type(name(), 'S')
    await user.tab()
    expect(await screen.findByRole('alert')).toHaveTextContent(s.saveFailed)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(name()).toHaveValue('S')
  })

  it('chooses and removes a photo', async () => {
    const user = await open()
    const file = new File([new Uint8Array([1, 2, 3])], 'me.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText(s.photo), file)
    expect(await screen.findByRole('img', { name: s.photoShown })).toBeVisible()
    expect(api.library.setPhoto).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]))
    await user.click(screen.getByRole('button', { name: s.removePhoto }))
    await waitFor(() => expect(screen.queryByRole('img', { name: s.photoShown })).not.toBeInTheDocument())
    expect(screen.getByLabelText(s.photo)).toHaveFocus()
  })

  it('explains a photo that cannot be used', async () => {
    const user = await open(() => {
      api.library.setPhoto.mockRejectedValue(new WriterError('validation', 'bad'))
    })
    const file = new File(['x'], 'me.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText(s.photo), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(s.photoProblem)
  })

  it('shows a failure to load and can retry', async () => {
    api.library.writer.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const { user } = show(<SettingsScreen />)
    expect(await screen.findByRole('alert')).toHaveTextContent(s.writerLoadFailed)
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    await ready()
  })
})

describe('backups', () => {
  it('lists kind, date and size, with the date only for daily backups', async () => {
    api.backups.list.mockResolvedValue(backups)
    openSettings()
    await screen.findByRole('table')
    const format = (createdAt: string, options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('en', options).format(new Date(createdAt))
    const full = { dateStyle: 'medium', timeStyle: 'short' } as const
    expect(rows()).toEqual([
      [en.backupKind.manual, format(backups[0].createdAt, full), '2.5 MB'],
      [en.backupKind.premigrate, format(backups[1].createdAt, full), '300 kB'],
      [en.backupKind.daily, format(backups[2].createdAt, { dateStyle: 'medium' }), '0.5 kB']
    ])
    expect(rows()[2][1]).not.toMatch(/\d:\d\d/)
  })

  it('says when there are none', async () => {
    openSettings()
    expect(await screen.findByText(en.settings.noBackups)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows a translated failure when they cannot be listed and can retry', async () => {
    api.backups.list.mockRejectedValueOnce(new WriterError('internal', 'EPERM secret'))
    api.backups.list.mockResolvedValue(backups)
    const { user } = openSettings()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(en.settings.listFailed)
    expect(document.body).not.toHaveTextContent('EPERM')
    expect(screen.queryByText(en.settings.noBackups)).not.toBeInTheDocument()
    await user.click(button(en.common.retry))
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('backs up once while in flight, reports success and refreshes the list', async () => {
    const running = held<BackupResult>()
    api.backups.runNow.mockReturnValueOnce(running.promise)
    const { user } = openSettings()
    await screen.findByText(en.settings.noBackups)
    await user.click(button(en.settings.backUpNow))
    expect(button(en.settings.backUpNow)).toBeDisabled()
    await user.click(button(en.settings.backUpNow))
    expect(api.backups.runNow).toHaveBeenCalledTimes(1)
    api.backups.list.mockResolvedValue(backups)
    await act(async () => running.release({ ok: true, file: 'manual.db' }))
    expect(screen.getByText(en.settings.backupDone)).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(button(en.settings.backUpNow)).toBeEnabled()
  })

  it('shows a translated message instead of the returned error text', async () => {
    api.backups.runNow.mockResolvedValue({ ok: false, error: 'Something went wrong' })
    api.backups.list.mockResolvedValue(backups)
    applyLanguage('ar')
    const { user } = openSettings()
    await user.click(button(ar.settings.backUpNow))
    expect(await screen.findByRole('alert')).toHaveTextContent(ar.settings.backupFailed)
    expect(document.body).not.toHaveTextContent('Something went wrong')
    expect(screen.queryByText(ar.settings.backupDone)).not.toBeInTheDocument()
  })

  it('translates a rejected backup request and clears the message on the next success', async () => {
    api.backups.runNow.mockRejectedValueOnce(new WriterError('internal', 'raw'))
    const { user } = openSettings()
    await user.click(button(en.settings.backUpNow))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    await user.click(button(en.settings.backUpNow))
    expect(await screen.findByText(en.settings.backupDone)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('opens the backups folder and reports a failure to do so', async () => {
    api.backups.openFolder.mockRejectedValueOnce(new WriterError('internal', 'raw'))
    const { user } = openSettings()
    await user.click(button(en.settings.openFolder))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    await user.click(button(en.settings.openFolder))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(api.backups.openFolder).toHaveBeenCalledTimes(2)
  })
})

describe('StartupWarnings', () => {
  const raw = 'The daily backup failed: EPERM secret'

  it('shows one translated notice without the raw text and can be dismissed', async () => {
    api.startup.warnings.mockResolvedValue([raw])
    const { user } = show(<StartupWarnings />)
    expect(await screen.findByText(en.startup.warning)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('EPERM')
    expect(screen.queryByText(en.startup.count.replace('{{count}}', '1'))).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(button(en.startup.dismiss))
    expect(screen.queryByText(en.startup.warning)).not.toBeInTheDocument()
  })

  it('adds the number of warnings when there are several', async () => {
    api.startup.warnings.mockResolvedValue([raw, raw, raw])
    show(<StartupWarnings />)
    expect(await screen.findByText(en.startup.warning)).toBeInTheDocument()
    expect(screen.getByText(en.startup.count.replace('{{count}}', '3'))).toBeInTheDocument()
    expect(screen.getAllByText(en.startup.warning)).toHaveLength(1)
  })

  it('renders nothing without warnings', async () => {
    const { container } = show(<StartupWarnings />)
    await waitFor(() => expect(api.startup.warnings).toHaveBeenCalled())
    await act(async () => {})
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when the warnings cannot be read, and asks again next time', async () => {
    api.startup.warnings.mockRejectedValueOnce(new WriterError('internal', 'raw'))
    const first = show(<StartupWarnings />)
    await act(async () => {})
    expect(first.container).toBeEmptyDOMElement()
    first.unmount()
    api.startup.warnings.mockResolvedValue([raw])
    show(<StartupWarnings />)
    expect(await screen.findByText(en.startup.warning)).toBeInTheDocument()
  })

  it('does not come back after being dismissed', async () => {
    api.startup.warnings.mockResolvedValue([raw])
    const first = show(
      <StrictMode>
        <StartupWarnings />
      </StrictMode>
    )
    await first.user.click(await screen.findByRole('button', { name: en.startup.dismiss }))
    first.unmount()
    const second = show(<StartupWarnings />)
    await act(async () => {})
    expect(second.container).toBeEmptyDOMElement()
  })

  it('does not come back when a duplicate request answers after dismissal', async () => {
    const slow = held<string[]>()
    api.startup.warnings.mockReturnValueOnce(slow.promise)
    api.startup.warnings.mockResolvedValueOnce([raw])
    const { user } = show(
      <>
        <StartupWarnings />
      </>
    )
    void useStartupStore.getState().load()
    await user.click(await screen.findByRole('button', { name: en.startup.dismiss }))
    await act(async () => slow.release([raw]))
    expect(screen.queryByText(en.startup.warning)).not.toBeInTheDocument()
  })
})

describe('library', () => {
  it('shows the warnings and links to the settings and back', async () => {
    api.startup.warnings.mockResolvedValue(['raw'])
    const { user } = show(
      <Routes>
        <Route path="/" element={<LibraryScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
      </Routes>,
      '/'
    )
    expect(await screen.findByText(en.startup.warning)).toBeInTheDocument()
    await openMenu(user)
    await user.click(screen.getByRole('link', { name: en.settings.title }))
    expect(screen.getByRole('heading', { level: 1, name: en.settings.title })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: en.library.title }))
    expect(screen.getByRole('heading', { level: 1, name: en.library.title })).toBeInTheDocument()
  })
})
