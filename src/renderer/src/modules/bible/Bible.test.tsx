import { WriterError } from '@shared/ipc'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useBibleStore } from '../../state/bibleStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { currentPath, openWorkspace } from '../../workspace/testWorkspace'

const b = en.bible
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  resetSaves()
  useBibleStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function open(path = '/project/p1/bible') {
  const user = openWorkspace(api, path)
  const onProfile = /\/bible\/(?!map|graph)[^/]+$/.test(path)
  if (onProfile) await screen.findByRole('textbox', { name: b.name })
  else await screen.findByRole('heading', { name: en.module.bible.title })
  await waitFor(() => expect(screen.queryByText(en.common.loading)).not.toBeInTheDocument())
  return user
}

const seed = (id: string, title: string, rest: Record<string, unknown> = {}) =>
  api.bible.state.seed({ id, projectId: 'p1', title, ...rest })

describe('the story bible page', () => {
  it('opens from the menu as its own page with characters first', async () => {
    const user = openWorkspace(api, '/project/p1')
    await user.click(await screen.findByRole('button', { name: en.frame.menu }))
    const nav = await screen.findByRole('navigation', { name: en.workspace.modules })
    await user.click(within(nav).getByRole('link', { name: en.module.bible.title }))
    expect(currentPath()).toBe('/project/p1/bible')
    expect(await screen.findByRole('tab', { name: b.tab.character, selected: true })).toBeVisible()
    expect(screen.getByText(b.empty.character)).toBeVisible()
  })

  it('adds a character, opens its profile and lists it', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: b.new.character }))
    await user.type(screen.getByRole('textbox', { name: b.newName }), '  Mara  ')
    await user.click(screen.getByRole('button', { name: b.add }))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible/bible-1'))
    expect(api.bible.create).toHaveBeenCalledWith('p1', {
      typeKey: 'character',
      parentId: null,
      title: '  Mara  '
    })
    expect(await screen.findByRole('textbox', { name: b.name })).toHaveValue('Mara')
    await user.click(screen.getByRole('link', { name: b.backToList }))
    const list = await screen.findByRole('list', { name: b.tab.character })
    expect(within(list).getByRole('link', { name: 'Mara' })).toBeVisible()
  })

  it('adds from the keyboard and cancels with Escape', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: b.new.character }))
    await user.type(screen.getByRole('textbox', { name: b.newName }), 'Kai{Enter}')
    await waitFor(() => expect(api.bible.create).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible/bible-1'))
    await user.click(screen.getByRole('link', { name: b.backToList }))
    await user.click(await screen.findByRole('tab', { name: b.tab.term }))
    await user.click(screen.getByRole('button', { name: b.new.term }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: b.newName })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: b.new.term })).toBeVisible()
  })

  it('adds places and terms from their own tabs', async () => {
    const user = await open()
    await user.click(screen.getByRole('tab', { name: b.tab.location }))
    await user.click(screen.getByRole('button', { name: b.new.location }))
    await user.type(screen.getByRole('textbox', { name: b.newName }), 'Harbour{Enter}')
    await waitFor(() => expect(api.bible.create).toHaveBeenLastCalledWith('p1', expect.objectContaining({ typeKey: 'location' })))
    await user.click(await screen.findByRole('link', { name: b.backToList }))
    await user.click(await screen.findByRole('tab', { name: b.tab.term }))
    await user.click(screen.getByRole('button', { name: b.new.term }))
    await user.type(screen.getByRole('textbox', { name: b.newName }), 'Tidewalker{Enter}')
    await waitFor(() => expect(api.bible.create).toHaveBeenLastCalledWith('p1', expect.objectContaining({ typeKey: 'term' })))
    await user.click(await screen.findByRole('link', { name: b.backToList }))
    await user.click(await screen.findByRole('tab', { name: b.tab.term }))
    expect(await screen.findByRole('button', { name: 'Tidewalker' })).toBeVisible()
    await user.click(screen.getByRole('tab', { name: b.tab.location }))
    expect(screen.getByRole('link', { name: 'Harbour' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Tidewalker' })).not.toBeInTheDocument()
  })

  it('refuses an empty name without asking the main process', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: b.new.character }))
    expect(screen.getByRole('button', { name: b.add })).toBeDisabled()
    expect(api.bible.create).not.toHaveBeenCalled()
  })

  it('shows a failed add and keeps the typed name', async () => {
    api.bible.create.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const user = await open()
    await user.click(screen.getByRole('button', { name: b.new.character }))
    await user.type(screen.getByRole('textbox', { name: b.newName }), 'Mara{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(screen.getByRole('textbox', { name: b.newName })).toHaveValue('Mara')
  })

  it('renames a profile when the name loses focus or Enter is pressed', async () => {
    seed('c1', 'Mara')
    const user = await open('/project/p1/bible/c1')
    const name = await screen.findByRole('textbox', { name: b.name, description: '' })
    await user.clear(name)
    await user.type(name, 'Marit{Enter}')
    await waitFor(() => expect(api.bible.rename).toHaveBeenCalledWith('c1', 'Marit'))
    await waitFor(() => expect(name).toHaveValue('Marit'))
    await user.clear(name)
    await user.type(name, 'Other')
    await user.tab()
    await waitFor(() => expect(api.bible.rename).toHaveBeenCalledWith('c1', 'Other'))
  })

  it('puts the old name back when the new one is empty, escaped or refused', async () => {
    seed('c1', 'Mara')
    const user = await open('/project/p1/bible/c1')
    const name = await screen.findByRole('textbox', { name: b.name, description: '' })
    await user.clear(name)
    await user.tab()
    expect(name).toHaveValue('Mara')
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.validation)
    await user.clear(name)
    await user.type(name, 'Nope{Escape}')
    expect(name).toHaveValue('Mara')
    expect(api.bible.rename).not.toHaveBeenCalled()
    api.bible.rename.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await user.clear(name)
    await user.type(name, 'Lost{Enter}')
    await waitFor(() => expect(name).toHaveValue('Mara'))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
  })

  it('deletes only after confirming, then returns to the list', async () => {
    seed('c1', 'Mara')
    seed('c2', 'Kai')
    const user = await open('/project/p1/bible/c1')
    await user.click(await screen.findByRole('button', { name: en.common.delete }))
    const dialog = await screen.findByRole('dialog', { name: b.deleteHeading.replace('{{name}}', 'Mara') })
    await user.click(within(dialog).getByRole('button', { name: en.common.cancel }))
    expect(api.bible.delete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: en.common.delete }))
    await user.click(await screen.findByRole('button', { name: b.deleteConfirm }))
    await waitFor(() => expect(api.bible.delete).toHaveBeenCalledWith('c1'))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible'))
    expect(screen.queryByRole('link', { name: 'Mara' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kai' })).toBeVisible()
  })

  it('leaves an unknown profile for the list', async () => {
    openWorkspace(api, '/project/p1/bible/gone')
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible'))
  })

  it('searches all three kinds and shows how to clear the search', async () => {
    seed('c1', 'Mara Lindqvist')
    seed('l1', 'Marsh Road', { typeKey: 'location' })
    seed('t1', 'Tidewalker', { typeKey: 'term' })
    const user = await open()
    await user.type(screen.getByRole('searchbox', { name: b.search }), 'mar')
    const results = await screen.findByRole('list', { name: b.results })
    expect(within(results).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual([
      'Mara Lindqvist',
      'Marsh Road'
    ])
    await user.clear(screen.getByRole('searchbox', { name: b.search }))
    await user.type(screen.getByRole('searchbox', { name: b.search }), 'zzz')
    expect(await screen.findByText(b.noMatches)).toBeVisible()
    await user.clear(screen.getByRole('searchbox', { name: b.search }))
    expect(screen.getByRole('list', { name: b.tab.character })).toBeVisible()
  })

  it('shows a failed search', async () => {
    api.bible.search.mockRejectedValue(new WriterError('internal', 'x'))
    const user = await open()
    await user.type(screen.getByRole('searchbox', { name: b.search }), 'mar')
    expect(await screen.findByText(b.searchFailed)).toBeVisible()
  })

  it('keeps regions under their place and moves a place into one', async () => {
    seed('l1', 'Coast', { typeKey: 'location' })
    seed('l2', 'Bay', { typeKey: 'location', parentId: 'l1' })
    seed('l3', 'Inland', { typeKey: 'location' })
    const user = await open()
    await user.click(screen.getByRole('tab', { name: b.tab.location }))
    const list = await screen.findByRole('list', { name: b.tab.location })
    const coast = within(list).getByRole('link', { name: 'Coast' }).closest('li')!
    expect(within(coast).getByRole('link', { name: 'Bay' })).toBeVisible()
    await user.click(within(list).getByRole('link', { name: 'Inland' }))
    await screen.findByRole('textbox', { name: b.name })
    await user.selectOptions(screen.getByRole('combobox', { name: b.regionOf }), 'l1')
    await waitFor(() => expect(api.bible.move).toHaveBeenCalledWith('l3', 'l1'))
    await user.selectOptions(screen.getByRole('combobox', { name: b.regionOf }), '')
    await waitFor(() => expect(api.bible.move).toHaveBeenLastCalledWith('l3', null))
  })

  it('offers regions only for places and never for a place that holds regions', async () => {
    seed('l1', 'Coast', { typeKey: 'location' })
    seed('l2', 'Bay', { typeKey: 'location', parentId: 'l1' })
    seed('c1', 'Mara')
    await open('/project/p1/bible/l1')
    expect(screen.queryByRole('combobox', { name: b.regionOf })).not.toBeInTheDocument()
    expect(await screen.findByRole('textbox', { name: b.name })).toHaveValue('Coast')
  })

  it('shows a load failure with a way to retry', async () => {
    api.bible.list.mockRejectedValueOnce(new WriterError('internal', 'x'))
    openWorkspace(api, '/project/p1/bible')
    expect(await screen.findByText(new RegExp(b.loadFailed))).toBeVisible()
    const retry = screen.getByRole('button', { name: en.common.retry })
    retry.click()
    await waitFor(() => expect(screen.getByRole('tab', { name: b.tab.character })).toBeVisible())
  })
})

describe('the story bible page in Arabic', () => {
  it('shows Arabic labels, right-to-left, with Arabic names', async () => {
    applyLanguage('ar')
    seed('c1', 'مريم')
    seed('c2', 'سلمى')
    const user = openWorkspace(api, '/project/p1/bible')
    expect(await screen.findByRole('tab', { name: ar.bible.tab.character })).toBeVisible()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    const list = screen.getByRole('list', { name: ar.bible.tab.character })
    expect(within(list).getAllByRole('link').map((link) => link.textContent)).toHaveLength(2)
    await user.click(within(list).getByRole('link', { name: 'مريم' }))
    expect(await screen.findByRole('textbox', { name: ar.bible.name })).toHaveValue('مريم')
  })
})
