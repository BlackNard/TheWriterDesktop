import { WriterError } from '@shared/ipc'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { App } from '../App'
import { applyLanguage } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { resetSaves } from '../state/autosave'
import { useCommands } from '../state/commandStore'
import { flushPendingEdits } from '../state/flush'
import { useIdeasStore } from '../state/ideasStore'
import { useLibraryStore } from '../state/libraryStore'
import { useManuscriptStore } from '../state/manuscriptStore'
import { useProjectsStore } from '../state/projectsStore'
import { useSettingsStore } from '../state/settingsStore'
import { useToasts } from '../state/toasts'
import { useWorkspaceStore } from '../state/workspaceStore'
import { fakeApi, fakeProject } from '../testApi'
import { applyTheme } from '../theme/theme'

const c = en.capture
const i = en.inbox
const OLD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'Salt Harbour')])
  setApi(api)
  localStorage.clear()
  window.location.hash = '#/'
  useSettingsStore.setState({ settings: null })
})

afterEach(() => {
  resetSaves()
  useCommands.getState().close()
  useIdeasStore.setState({ ideas: null })
  useManuscriptStore.getState().reset()
  useProjectsStore.setState({ projects: [], loaded: false })
  useLibraryStore.setState({ overview: null })
  useWorkspaceStore.getState().reset()
  useToasts.getState().clear()
  applyLanguage('en')
  applyTheme('light')
})

async function start() {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('button', { name: /^Salt Harbour/ })
  await act(async () => undefined)
  return user
}

const shortcut = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    code: 'KeyI',
    ctrlKey: true,
    shiftKey: true
  })
const dialog = () => screen.getByRole('dialog', { name: c.title })
const gone = () =>
  waitFor(() => expect(screen.queryByRole('dialog', { name: c.title })).not.toBeInTheDocument())
const text = () => within(dialog()).getByRole('textbox', { name: c.text })
const where = () => within(dialog()).getByRole('combobox', { name: c.where })
const inDialog = (name: string) => within(dialog()).getByRole('button', { name })
const inbox = () => screen.getByRole('complementary', { name: i.title })
const fill = (template: string, value: string) => template.replace('{{text}}', value)

async function openNovel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^Salt Harbour/ }))
  await screen.findByRole('heading', { name: en.module.manuscript.title })
}

describe('the capture box', () => {
  it('opens from any page with Ctrl+Shift+I and from the header button', async () => {
    const user = await start()
    shortcut()
    expect(text()).toHaveFocus()
    await user.keyboard('{Escape}')
    await gone()
    await user.click(screen.getByRole('button', { name: c.button }))
    expect(text()).toHaveFocus()
  })

  it('keeps what was typed when it is closed', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), 'A lighthouse{Escape}')
    await gone()
    await waitFor(() => expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'A lighthouse' }]))
    expect(await within(inbox()).findByText('A lighthouse')).toBeVisible()
  })

  it('keeps what was typed when the app closes', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), 'Half a thought')
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'Half a thought' }])
  })

  it('keeps nothing when nothing was typed', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), '   {Escape}')
    await gone()
    expect(api.ideas.stored()).toEqual([])
  })

  it('saves on Enter and starts a new line on Shift+Enter', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), 'One{Shift>}{Enter}{/Shift}Two{Enter}')
    await gone()
    expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'One\nTwo' }])
    expect(useToasts.getState().toasts.map((toast) => toast.message)).toEqual([c.saved])
  })

  it('files an idea with the novel that is open, or in the general inbox', async () => {
    const user = await start()
    await openNovel(user)
    shortcut()
    await waitFor(() => expect(where()).toHaveDisplayValue('Salt Harbour'))
    await user.type(text(), 'Mine{Enter}')
    await gone()
    shortcut()
    await user.selectOptions(where(), c.general)
    await user.type(text(), 'Anyone{Enter}')
    await gone()
    expect(api.ideas.stored()).toEqual([
      { projectId: null, text: 'Anyone' },
      { projectId: 'p1', text: 'Mine' }
    ])
  })

  it('throws an idea away only when asked', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), 'No{Escape}')
    await gone()
    shortcut()
    await user.type(text(), 'Never')
    await user.click(inDialog(c.discard))
    await gone()
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'No' }])
  })

  it('stays open with a translated error when saving fails, and keeps trying', async () => {
    const user = await start()
    api.ideas.keep.mockRejectedValueOnce(new WriterError('internal', 'SQLITE secret'))
    shortcut()
    await user.type(text(), 'Stubborn')
    await user.click(inDialog(c.save))
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(text()).toHaveValue('Stubborn')
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'Stubborn' }])
  })

  it('says so when closing could not save yet', async () => {
    const user = await start()
    api.ideas.keep.mockRejectedValueOnce(new WriterError('internal', 'x'))
    shortcut()
    await user.type(text(), 'Later{Escape}')
    await gone()
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((toast) => toast.message)).toContain(c.retrying)
    )
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toHaveLength(1)
  })

  it('keeps trying to throw an idea away when that fails', async () => {
    const user = await start()
    shortcut()
    await user.type(text(), 'Gone soon')
    await user.keyboard('{Escape}')
    await gone()
    api.ideas.put(OLD, null, 'Stays')
    shortcut()
    await user.type(text(), 'Throwaway')
    await waitFor(() => expect(api.ideas.stored()).toHaveLength(3), { timeout: 3000 })
    api.ideas.keep.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await user.click(inDialog(c.discard))
    await gone()
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((toast) => toast.message)).toContain(c.discarding)
    )
    await act(() => flushPendingEdits())
    expect(api.ideas.stored().map((idea) => idea.text)).toEqual(['Stays', 'Gone soon'])
  })

  it('does not claim the general inbox while the novels are unknown', async () => {
    const user = await start()
    await openNovel(user)
    api.projects.list.mockRejectedValue(new WriterError('internal', 'x'))
    shortcut()
    await act(async () => undefined)
    expect(where()).toHaveValue('p1')
    expect(where()).toHaveDisplayValue(en.common.loading)
  })

  it('works in Arabic', async () => {
    await start()
    applyLanguage('ar')
    shortcut()
    expect(screen.getByRole('dialog', { name: ar.capture.title })).toBeVisible()
  })
})

describe('the inbox in the library', () => {
  const old = () => void api.ideas.put(OLD, 'p1', 'The sea remembers')

  it('says when it is empty', async () => {
    await start()
    expect(await within(inbox()).findByText(i.empty)).toBeVisible()
  })

  it('takes a line typed straight into it', async () => {
    const user = await start()
    const line = () => screen.getByRole<HTMLInputElement>('textbox', { name: c.text })
    await user.type(line(), 'Quick one{Enter}')
    await waitFor(() => expect(line().value).toBe(''))
    expect(line()).toHaveFocus()
    expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'Quick one' }])
    expect(await within(inbox()).findByText('Quick one')).toBeVisible()
  })

  it('keeps a half-typed line when the page is left', async () => {
    const user = await start()
    await user.type(screen.getByRole('textbox', { name: c.text }), 'Unfinished')
    await openNovel(user)
    await waitFor(() => expect(api.ideas.stored()).toEqual([{ projectId: null, text: 'Unfinished' }]))
  })

  it('shows where an idea belongs and edits it', async () => {
    old()
    const user = await start()
    expect(await within(inbox()).findByText('Salt Harbour')).toBeVisible()
    await user.click(within(inbox()).getByRole('button', { name: 'The sea remembers' }))
    const editor = screen.getByRole('dialog', { name: c.editTitle })
    const box = within(editor).getByRole('textbox', { name: c.text })
    expect(box).toHaveValue('The sea remembers')
    expect(within(editor).queryByRole('button', { name: c.discard })).not.toBeInTheDocument()
    await user.type(box, ' everything{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.ideas.stored()).toEqual([{ projectId: 'p1', text: 'The sea remembers everything' }])
    expect(await within(inbox()).findByText('The sea remembers everything')).toBeVisible()
  })

  it('keeps an idea while its text is being replaced', async () => {
    old()
    const user = await start()
    await user.click(await within(inbox()).findByRole('button', { name: 'The sea remembers' }))
    const box = within(screen.getByRole('dialog')).getByRole('textbox', { name: c.text })
    await user.clear(box)
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toHaveLength(1)
    await user.click(box)
    await user.type(box, 'New words{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.ideas.stored()).toEqual([{ projectId: 'p1', text: 'New words' }])
  })

  it('removes an idea closed with no text', async () => {
    old()
    const user = await start()
    await user.click(await within(inbox()).findByRole('button', { name: 'The sea remembers' }))
    await user.clear(within(screen.getByRole('dialog')).getByRole('textbox', { name: c.text }))
    await user.keyboard('{Escape}')
    expect(await within(inbox()).findByText(i.empty)).toBeVisible()
  })

  it('keeps unsaved edits when a delete fails', async () => {
    old()
    const user = await start()
    api.ideas.keep.mockRejectedValue(new WriterError('internal', 'x'))
    await user.click(await within(inbox()).findByRole('button', { name: 'The sea remembers' }))
    await user.type(within(screen.getByRole('dialog')).getByRole('textbox', { name: c.text }), ' more')
    await user.keyboard('{Escape}')
    await user.click(within(inbox()).getByRole('button', { name: fill(i.delete, 'The sea remembers') }))
    await user.click(screen.getByRole('button', { name: i.deleteConfirm }))
    expect(await screen.findByRole('alert')).toBeVisible()
    await user.click(screen.getByRole('button', { name: en.common.cancel }))
    api.ideas.keep.mockImplementation(async (id, projectId, value) => api.ideas.put(id, projectId, value))
    await act(() => flushPendingEdits())
    expect(api.ideas.stored()).toEqual([{ projectId: 'p1', text: 'The sea remembers more' }])
  })

  it('deletes an idea after asking', async () => {
    old()
    const user = await start()
    await user.click(
      await within(inbox()).findByRole('button', { name: fill(i.delete, 'The sea remembers') })
    )
    await user.click(screen.getByRole('button', { name: i.deleteConfirm }))
    expect(await within(inbox()).findByText(i.empty)).toBeVisible()
    expect(api.ideas.stored()).toEqual([])
  })

  it('shows a failure to load and can retry', async () => {
    api.ideas.list.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const user = await start()
    expect(await within(inbox()).findByRole('alert')).toHaveTextContent(i.loadFailed)
    await user.click(within(inbox()).getByRole('button', { name: en.common.retry }))
    expect(await within(inbox()).findByText(i.empty)).toBeVisible()
  })
})

describe('the ideas page of a novel', () => {
  it('lists the ideas of that novel only and captures new ones for it', async () => {
    api.ideas.put(OLD, 'p1', 'Mine')
    api.ideas.put('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'General one')
    const user = await start()
    await openNovel(user)
    fireEvent.keyDown(document.body, { code: 'Digit4', ctrlKey: true })
    expect(await screen.findByRole('heading', { name: en.module.ideas.title })).toBeVisible()
    expect(await screen.findByText('Mine')).toBeVisible()
    expect(screen.queryByText('General one')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: i.new }))
    await user.type(text(), 'Another{Enter}')
    await gone()
    expect(await screen.findByText('Another')).toBeVisible()
  })
})
