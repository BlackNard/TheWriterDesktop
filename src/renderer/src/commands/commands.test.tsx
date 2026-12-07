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
import { useBibleStore } from '../state/bibleStore'
import { useCommands } from '../state/commandStore'
import { useLibraryStore } from '../state/libraryStore'
import { useManuscriptStore } from '../state/manuscriptStore'
import { useProjectsStore } from '../state/projectsStore'
import { useSettingsStore } from '../state/settingsStore'
import { useToasts } from '../state/toasts'
import { useWorkspaceStore } from '../state/workspaceStore'
import { fakeApi, fakeProject } from '../testApi'
import { applyTheme } from '../theme/theme'

const p = { ...en.palette, newProject: en.library.newProject }
const textOf = (name: string) => en.editor.text.replace('{{name}}', name)
const s = en.shortcuts
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'Salt Harbour'), fakeProject('p2', 'Notebook', { blueprintId: 'blank' })])
  setApi(api)
  localStorage.clear()
  useSettingsStore.setState({ settings: null })
})

afterEach(() => {
  resetSaves()
  useBibleStore.getState().reset()
  useCommands.getState().close()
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
  return user
}

function press(code: string, key = '') {
  fireEvent.keyDown(document.activeElement ?? document.body, { code, key, ctrlKey: true })
}

const palette = () => screen.getByRole('dialog', { name: p.title })
const box = () => within(palette()).getByRole('combobox', { name: p.input })
const options = () => within(palette()).queryAllByRole('option')
const chosen = () => options().find((option) => option.getAttribute('aria-selected') === 'true')
const option = (name: string) => within(palette()).queryByRole('option', { name: new RegExp(`^${name}`) })
const heading = (name: string) => screen.findByRole('heading', { name })

async function ask(user: ReturnType<typeof userEvent.setup>, query: string, first: string) {
  press('KeyK')
  await user.type(box(), query)
  await waitFor(() => expect(chosen()).toHaveTextContent(first))
}

async function run(user: ReturnType<typeof userEvent.setup>, query: string, first = query) {
  await ask(user, query, first)
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: p.title })).not.toBeInTheDocument())
}

async function openNovel(user: ReturnType<typeof userEvent.setup>) {
  await run(user, 'Salt', 'Salt Harbour')
  await heading(en.module.manuscript.title)
}

const seed = async (typeKey: 'chapter' | 'scene' | 'event', title: string) =>
  (await api.manuscript.create('p1', { typeKey, parentId: null, title })).id

describe('command palette', () => {
  it('opens from the keyboard, closes with Escape and returns focus', async () => {
    const user = await start()
    const opener = screen.getByRole('button', { name: /^Salt Harbour/ })
    opener.focus()
    press('KeyK')
    expect(box()).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('closes again with the same keys', async () => {
    await start()
    press('KeyK')
    press('KeyK')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens from its header button', async () => {
    const user = await start()
    await user.click(screen.getByRole('button', { name: p.title }))
    expect(box()).toHaveFocus()
  })

  it('moves through the results with the arrows, wrapping at both ends', async () => {
    const user = await start()
    press('KeyK')
    await waitFor(() => expect(option('Notebook')).toBeInTheDocument())
    const all = options()
    expect(chosen()).toBe(all[0])
    await user.keyboard('{ArrowDown}')
    expect(chosen()).toBe(all[1])
    expect(box()).toHaveAttribute('aria-activedescendant', all[1].id)
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(chosen()).toBe(all[all.length - 1])
    await user.keyboard('{ArrowDown}')
    expect(chosen()).toBe(all[0])
  })

  it('says when nothing matches and does nothing on Enter', async () => {
    const user = await start()
    press('KeyK')
    await user.type(box(), 'zzzz')
    expect(within(palette()).getByText(p.none)).toBeVisible()
    await user.keyboard('{Enter}')
    expect(palette()).toBeInTheDocument()
  })

  it('lists chapters with their numbers', async () => {
    await seed('chapter', 'The first tide')
    await seed('chapter', 'The second tide')
    const user = await start()
    await openNovel(user)
    await ask(user, 'tide', '1. The first tide')
    expect(options()[1]).toHaveTextContent('2. The second tide')
  })

  it('jumps to a character, place or term by name', async () => {
    api.bible.state.seed({ id: 'c1', projectId: 'p1', title: 'Mara Lindqvist' })
    api.bible.state.seed({ id: 't1', projectId: 'p1', title: 'Tidewalker', typeKey: 'term' })
    const user = await start()
    await openNovel(user)
    await ask(user, 'tidew', 'Tidewalker')
    expect(chosen()).toHaveTextContent(p.kind.term)
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('textbox', { name: en.bible.name })).toHaveValue('Tidewalker')
  })

  it('finds a profile added after the palette was first filled', async () => {
    const user = await start()
    await openNovel(user)
    await act(async () => {
      await useBibleStore.getState().load('p1')
      await useBibleStore.getState().create({ typeKey: 'character', parentId: null, title: 'Lena' })
    })
    await ask(user, 'lena', 'Lena')
    expect(chosen()).toHaveTextContent(p.kind.character)
  })

  it('opens a novel and jumps to one of its chapters', async () => {
    await seed('chapter', 'The first tide')
    const user = await start()
    await openNovel(user)
    await run(user, 'first tide', 'The first tide')
    const page = await screen.findByRole('textbox', { name: textOf('The first tide') })
    await waitFor(() => expect(page).toHaveFocus())
  })

  it('jumps to a card with its title ready, also past a search', async () => {
    for (const heading of ['The storm', 'The calm']) {
      await api.manuscript.update(await seed('event', heading), { heading })
    }
    const user = await start()
    await openNovel(user)
    await run(user, 'storm', 'The storm')
    const title = () => screen.getByDisplayValue('The storm')
    await waitFor(() => expect(title()).toHaveFocus())
    await user.type(screen.getByRole('searchbox', { name: en.events.search }), 'zzzz')
    await run(user, 'storm', 'The storm')
    await waitFor(() => expect(title()).toHaveFocus())
  })

  it('adds a scene card ready to type in', async () => {
    const user = await start()
    await openNovel(user)
    await run(user, p.newScene)
    const first = await screen.findByRole('textbox', { name: 'Scene 1, point 1' })
    await waitFor(() => expect(first).toHaveFocus())
  })

  it('adds a chapter and opens it', async () => {
    const user = await start()
    await openNovel(user)
    await run(user, p.newChapter)
    expect(await screen.findByRole('textbox', { name: textOf('Chapter 1') })).toBeInTheDocument()
  })

  it('offers only what the open novel shows', async () => {
    const user = await start()
    press('KeyK')
    expect(option(p.newChapter)).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    await run(user, 'Notebook')
    await heading(en.module.manuscript.title)
    press('KeyK')
    await waitFor(() => expect(option(p.newChapter)).toBeInTheDocument())
    expect(option(p.newScene)).not.toBeInTheDocument()
    expect(option(en.module.plot.title)).not.toBeInTheDocument()
  })

  it('goes to settings and switches theme and language', async () => {
    const user = await start()
    await run(user, en.frame.theme)
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    await run(user, p.goSettings)
    await heading(en.settings.title)
    await run(user, p.language)
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'))
    press('KeyK')
    expect(screen.getByRole('dialog', { name: ar.palette.title })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: new RegExp(ar.palette.goLibrary) })).toBeInTheDocument()
  })

  it('keeps its actions when the lists cannot be loaded', async () => {
    const user = await start()
    api.projects.list.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    press('KeyK')
    expect(await within(palette()).findByRole('alert')).toHaveTextContent(p.loadFailed)
    expect(document.body).not.toHaveTextContent('SQLITE')
    await user.type(box(), p.goSettings)
    await user.keyboard('{Enter}')
    await heading(en.settings.title)
  })
})

describe('keyboard shortcuts', () => {
  it('lists them with ? and Ctrl+/, but leaves ? to a text box', async () => {
    const user = await start()
    await user.keyboard('?')
    const list = screen.getByRole('dialog', { name: s.title })
    expect(within(list).getByText(s.rows.palette)).toBeVisible()
    await user.keyboard('{Escape}')
    await openNovel(user)
    await user.click(screen.getByRole('button', { name: en.manuscript.newChapter }))
    const title = await screen.findByDisplayValue('Chapter 1')
    title.focus()
    await user.keyboard('?')
    expect(screen.queryByRole('dialog', { name: s.title })).not.toBeInTheDocument()
    press('Slash')
    expect(screen.getByRole('dialog', { name: s.title })).toBeInTheDocument()
  })

  it('opens the list from its header button', async () => {
    const user = await start()
    await user.click(screen.getByRole('button', { name: s.title }))
    await user.click(within(screen.getByRole('dialog', { name: s.title })).getByRole('button', { name: s.close }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('moves between the library, settings and the pages of a novel', async () => {
    const user = await start()
    press('Comma')
    await heading(en.settings.title)
    press('Digit0')
    await heading(en.library.title)
    await openNovel(user)
    press('Digit3')
    await heading(en.module.plot.title)
    press('Digit1')
    await heading(en.module.manuscript.title)
    press('Digit0')
    await heading(en.library.title)
  })

  it('starts a new chapter in a novel and a new novel in the library', async () => {
    const user = await start()
    press('KeyN')
    expect(screen.getByRole('dialog', { name: en.newProject.heading })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await openNovel(user)
    press('KeyN')
    expect(await screen.findByRole('textbox', { name: textOf('Chapter 1') })).toBeInTheDocument()
  })

  it('waits while a dialog is open', async () => {
    await start()
    press('KeyN')
    press('Comma')
    press('KeyK')
    await act(async () => undefined)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: en.library.title })).toBeInTheDocument()
  })
})
