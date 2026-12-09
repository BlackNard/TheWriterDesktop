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
  api.bible.state.seed({ id: 'c1', projectId: 'p1', title: 'Mara' })
  api.bible.state.seed({ id: 'c2', projectId: 'p1', title: 'Jonas' })
  api.bible.state.seed({ id: 'l1', projectId: 'p1', title: 'Harbour', typeKey: 'location' })
})

afterEach(() => {
  vi.restoreAllMocks()
  resetSaves()
  useBibleStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function open(path: string, heading: string) {
  const user = openWorkspace(api, path)
  await screen.findByRole('heading', { name: heading })
  return user
}

describe('appears in', () => {
  it('lists the chapters that name the profile and links to them', async () => {
    api.bible.state.appearances.set('c1', [
      { id: 'ch1', title: 'The pier', typeKey: 'chapter', position: 1 }
    ])
    await open('/project/p1/bible/c1?tab=timeline', b.appearsIn)
    const list = await screen.findByRole('list', { name: b.appearsIn })
    expect(within(list).getByRole('link', { name: 'The pier' })).toHaveAttribute(
      'href',
      '/project/p1/manuscript/ch1'
    )
  })

  it('says so when no chapter names the profile', async () => {
    await open('/project/p1/bible/c1?tab=timeline', b.appearsIn)
    expect(await screen.findByText(b.appearsNowhere)).toBeVisible()
  })

  it('shows a calm message when the search fails', async () => {
    api.bible.appearances.mockRejectedValueOnce(new Error('boom'))
    await open('/project/p1/bible/c1?tab=timeline', b.appearsIn)
    expect(await screen.findByText(b.appearsFailed)).toBeVisible()
  })
})

describe('relationships', () => {
  it('adds a typed relationship and shows it on both profiles', async () => {
    const user = await open('/project/p1/bible/c1?tab=graph', b.relationships)
    expect(await screen.findByText(b.noRelationships)).toBeVisible()
    const add = screen.getByRole('button', { name: b.addRelationship })
    expect(add).toBeDisabled()
    await user.selectOptions(screen.getByRole('combobox', { name: b.relatedProfile }), 'c2')
    await user.type(screen.getByRole('textbox', { name: b.relationType }), 'sister of')
    await user.click(add)
    await waitFor(() => expect(api.connections.link).toHaveBeenCalledWith('c1', 'c2', 'sister of'))
    const list = await screen.findByRole('list', { name: b.relationships })
    expect(list).toHaveTextContent('Mara sister of Jonas')
    await user.click(within(list).getByRole('link', { name: b.openProfile }))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible/c2'))
    expect(await screen.findByRole('list', { name: b.relationships })).toHaveTextContent('Mara sister of Jonas')
  })

  it('removes a relationship', async () => {
    await api.connections.link('c1', 'c2', 'rival of')
    const user = await open('/project/p1/bible/c1?tab=graph', b.relationships)
    await user.click(
      await screen.findByRole('button', {
        name: b.removeRelationship.replace('{{label}}', 'rival of').replace('{{name}}', 'Jonas')
      })
    )
    expect(await screen.findByText(b.noRelationships)).toBeVisible()
    expect(api.connections.unlink).toHaveBeenCalledWith('c1', 'c2', 'rival of')
  })

  it('shows the error of a refused relationship', async () => {
    api.connections.link.mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'validation' })
    )
    const user = await open('/project/p1/bible/c1?tab=graph', b.relationships)
    await user.selectOptions(await screen.findByRole('combobox', { name: b.relatedProfile }), 'c2')
    await user.type(screen.getByRole('textbox', { name: b.relationType }), 'x')
    await user.click(screen.getByRole('button', { name: b.addRelationship }))
    expect(await screen.findByRole('alert')).toBeVisible()
  })
})

describe('map and graph', () => {
  it('opens from the profile', async () => {
    const user = await open('/project/p1/bible/c1?tab=graph', b.relationships)
    await user.click(screen.getByRole('link', { name: b.openMap }))
    await screen.findByRole('heading', { name: b.mapTitle })
    expect(currentPath()).toBe('/project/p1/bible/map')
  })

  it('draws characters with their relationships and opens a profile on click', async () => {
    await api.connections.link('c1', 'c2', 'sister of')
    const user = await open('/project/p1/bible/map', b.mapTitle)
    const picture = await screen.findByRole('group', { name: b.mapTitle })
    expect(within(picture).getByRole('link', { name: 'Mara' })).toBeInTheDocument()
    expect(within(picture).getByRole('link', { name: 'Jonas' })).toBeInTheDocument()
    expect(within(picture).queryByRole('link', { name: 'Harbour' })).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: b.connections })).toHaveTextContent('Mara sister of Jonas')
    await user.click(within(picture).getByRole('link', { name: 'Jonas' }))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible/c2'))
  })

  it('draws every profile and the links written in notes in the graph', async () => {
    api.bible.state.mentions.push({ sourceId: 'c1', targetId: 'l1', kind: 'mention', label: '' })
    await open('/project/p1/bible/graph', b.graphTitle)
    const picture = await screen.findByRole('group', { name: b.graphTitle })
    expect(within(picture).getByRole('link', { name: 'Harbour' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: b.connections })).toHaveTextContent(`Mara ${b.mentions} Harbour`)
  })

  it('opens a profile with the keyboard', async () => {
    const user = await open('/project/p1/bible/graph', b.graphTitle)
    const node = within(await screen.findByRole('group', { name: b.graphTitle })).getByRole('link', { name: 'Jonas' })
    node.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(currentPath()).toBe('/project/p1/bible/c2'))
  })

  it('offers a retry when the connections cannot be loaded', async () => {
    api.bible.graph.mockRejectedValueOnce(new Error('boom'))
    const user = openWorkspace(api, '/project/p1/bible/map')
    expect(await screen.findByText(new RegExp(b.graphFailed))).toBeVisible()
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await screen.findByRole('group', { name: b.mapTitle })).toBeVisible()
  })

  it('shows the pages in Arabic', async () => {
    applyLanguage('ar')
    await api.connections.link('c1', 'c2', 'x')
    openWorkspace(api, '/project/p1/bible/map')
    expect(await screen.findByRole('heading', { name: ar.bible.mapTitle })).toBeVisible()
  })
})
