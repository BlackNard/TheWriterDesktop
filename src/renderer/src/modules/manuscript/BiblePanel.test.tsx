import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WRITING_PROMPTS } from '@shared/prompts'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useIdeasStore } from '../../state/ideasStore'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { useWritingStore } from '../../state/writingStore'
import { fakeApi, fakeProject } from '../../testApi'
import { named, openWorkspace } from '../../workspace/testWorkspace'

const e = en.editor
const p = en.biblePanel
let api: ReturnType<typeof fakeApi>
let first: string

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
  first = (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })).id
  await api.manuscript.saveBody(first, doc('Old harbour'))
  api.manuscript.saveBody.mockClear()
  api.bible.state.seed({ id: 'c1', projectId: 'p1', title: 'Mara' })
  api.bible.state.seed({ id: 'c2', projectId: 'p1', title: 'Jonas' })
  api.bible.state.seed({ id: 'l1', projectId: 'p1', title: 'Harbour', typeKey: 'location' })
  api.bible.state.seed({ id: 't1', projectId: 'p1', title: 'Tidewalker', typeKey: 'term' })
  api.bible.state.seed({ id: 'x1', projectId: 'p2', title: 'Elsewhere' })
  await api.bible.update('c1', { fields: { role: 'Lighthouse keeper', age: '41' } })
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  useIdeasStore.setState({ ideas: null })
  applyLanguage('en')
})

async function editorFor(name: string): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(e.text, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

async function open() {
  const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
  const editor = await editorFor('First')
  await user.click(screen.getByRole('button', { name: p.title }))
  const panel = await screen.findByRole('complementary', { name: p.title })
  return { user, editor, panel }
}

describe('the story bible panel', () => {
  it('lists the characters of this novel only and opens a profile beside the text', async () => {
    const { user, panel } = await open()
    const list = await within(panel).findByRole('list', { name: en.bible.tab.character })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(panel).queryByText('Elsewhere')).not.toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: 'Mara' }))
    expect(await within(panel).findByText('Lighthouse keeper')).toBeVisible()
    expect(within(panel).getByText(en.bible.field.character.role)).toBeVisible()
    expect(within(panel).queryByText(en.bible.field.character.goal)).not.toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: 'Mara' }))
    expect(within(panel).queryByText('Lighthouse keeper')).not.toBeInTheDocument()
  })

  it('filters ignoring accents and letter variants in Arabic', async () => {
    api.bible.state.seed({ id: 'a1', projectId: 'p1', title: 'أحمد' })
    const { user, panel } = await open()
    await within(panel).findByRole('button', { name: 'Mara' })
    await user.type(within(panel).getByRole('textbox', { name: p.filter }), 'احمد')
    expect(within(panel).getByRole('button', { name: 'أحمد' })).toBeVisible()
    expect(within(panel).queryByRole('button', { name: 'Mara' })).not.toBeInTheDocument()
  })

  it('says a profile is empty when nothing is written in it', async () => {
    const { user, panel } = await open()
    await user.click(await within(panel).findByRole('button', { name: 'Jonas' }))
    expect(await within(panel).findByText(p.empty)).toBeVisible()
  })

  it('filters by name', async () => {
    const { user, panel } = await open()
    await within(panel).findByRole('button', { name: 'Mara' })
    await user.type(within(panel).getByRole('textbox', { name: p.filter }), 'jon')
    expect(within(panel).queryByRole('button', { name: 'Mara' })).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Jonas' })).toBeVisible()
    await user.clear(within(panel).getByRole('textbox', { name: p.filter }))
    await user.type(within(panel).getByRole('textbox', { name: p.filter }), 'zzz')
    expect(within(panel).getByText(p.none)).toBeVisible()
  })

  it('shows places, terms, ideas and prompts', async () => {
    await api.ideas.keep('i1', 'p1', 'A storm at the pier')
    await api.ideas.keep('i2', 'p2', 'Another novel idea')
    await api.ideas.keep('i3', null, 'A loose thought')
    const { user, panel } = await open()
    const show = within(panel).getByRole('combobox', { name: p.show })
    await user.selectOptions(show, 'location')
    expect(await within(panel).findByRole('button', { name: 'Harbour' })).toBeVisible()
    await user.selectOptions(show, 'term')
    expect(await within(panel).findByRole('button', { name: 'Tidewalker' })).toBeVisible()
    await user.selectOptions(show, 'ideas')
    expect(await within(panel).findByText('A storm at the pier')).toBeVisible()
    expect(within(panel).getByText('A loose thought')).toBeVisible()
    expect(within(panel).queryByText('Another novel idea')).not.toBeInTheDocument()
    await user.selectOptions(show, 'prompts')
    expect(within(panel).getAllByRole('listitem')).toHaveLength(WRITING_PROMPTS.length)
    expect(within(panel).getByText(en.biblePanel.prompt.door)).toBeVisible()
  })

  it('says so when there are no ideas', async () => {
    const { user, panel } = await open()
    await user.selectOptions(within(panel).getByRole('combobox', { name: p.show }), 'ideas')
    expect(await within(panel).findByText(p.noIdeas)).toBeVisible()
  })

  it('shows a calm message when the profiles cannot be loaded', async () => {
    api.bible.list.mockRejectedValueOnce(new Error('boom'))
    const { panel } = await open()
    expect(await within(panel).findByText(en.error.internal)).toBeVisible()
  })

  it('closes with the same button', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: p.title }))
    expect(screen.queryByRole('complementary', { name: p.title })).not.toBeInTheDocument()
  })
})

describe('opening and closing the panel while writing', () => {
  it('keeps the editor, the cursor and the pending text, and saves them', async () => {
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    const editor = await editorFor('First')
    const element = editor.view.dom
    act(() => {
      editor.chain().focus('end').insertContent(' and new words').run()
    })
    await user.click(screen.getByRole('button', { name: p.title }))
    await screen.findByRole('complementary', { name: p.title })
    expect(editor.isDestroyed).toBe(false)
    expect(screen.getByRole('textbox', { name: named(e.text, 'First') })).toBe(element)
    act(() => {
      editor.commands.insertContent('!')
    })
    await user.click(screen.getByRole('button', { name: p.title }))
    expect(screen.queryByRole('complementary', { name: p.title })).not.toBeInTheDocument()
    expect(editor.isDestroyed).toBe(false)
    expect(editor.getText()).toContain('Old harbour and new words!')
    await flushPendingEdits()
    expect(JSON.stringify((await api.manuscript.get(first)).body)).toContain('Old harbour and new words!')
    expect(await screen.findByText(e.saved)).toBeVisible()
  })

  it('does not lose text typed while a save is under way', async () => {
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    const editor = await editorFor('First')
    let release: () => void = () => undefined
    const real = api.manuscript.saveBody.getMockImplementation()!
    api.manuscript.saveBody.mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return real(...args)
    })
    act(() => {
      editor.chain().focus('end').insertContent(' one').run()
    })
    const flushing = flushPendingEdits()
    await user.click(screen.getByRole('button', { name: p.title }))
    act(() => {
      editor.commands.insertContent(' two')
    })
    release()
    await flushing
    await flushPendingEdits()
    await waitFor(async () =>
      expect(JSON.stringify((await api.manuscript.get(first)).body)).toContain('Old harbour one two')
    )
  })
})

describe('in Arabic', () => {
  it('uses Arabic labels and keeps the panel beside the text', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    await screen.findByRole('textbox', { name: named(ar.editor.text, 'First') })
    await user.click(screen.getByRole('button', { name: ar.biblePanel.title }))
    const panel = await screen.findByRole('complementary', { name: ar.biblePanel.title })
    await user.selectOptions(within(panel).getByRole('combobox', { name: ar.biblePanel.show }), 'prompts')
    expect(within(panel).getByText(ar.biblePanel.prompt.door)).toBeVisible()
  })
})
