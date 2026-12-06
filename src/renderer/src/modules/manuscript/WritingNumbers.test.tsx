import type { Editor } from '@tiptap/core'
import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { useWritingStore } from '../../state/writingStore'
import { fakeApi, fakeProject } from '../../testApi'
import { named, openWorkspace } from '../../workspace/testWorkspace'

const e = en.editor
let api: ReturnType<typeof fakeApi>
let first: string

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  first = (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })).id
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  applyLanguage('en')
})

const line = (template: string, number: string, goal = '') =>
  template.replace('{{number}}', number).replace('{{goal}}', goal)

async function editorFor(name: string, template = e.text): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(template, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

const replace = (editor: Editor, text: string) =>
  act(() => {
    editor.chain().selectAll().insertContent(text).run()
  })

describe('the numbers under a chapter', () => {
  it('shows words, characters, the session and today', async () => {
    api.library.state.wordsToday = 1200
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    const editor = await editorFor('First')
    expect(await screen.findByText(line(e.today, '1,200'))).toBeVisible()
    expect(screen.getByText(line(e.session, '0'))).toBeVisible()
    await replace(editor, 'one two')
    expect(screen.getByText(line(en.manuscript.words, '2'))).toBeVisible()
    expect(screen.getByText(line(e.characters, '7'))).toBeVisible()
    await act(() => flushPendingEdits())
    expect(screen.getByText(line(e.session, '2'))).toBeVisible()
    expect(screen.getByText(line(e.today, '1,202'))).toBeVisible()
  })

  it('keeps the session and today when everything is deleted', async () => {
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    const editor = await editorFor('First')
    await replace(editor, 'one two three')
    await act(() => flushPendingEdits())
    await act(() => {
      editor.chain().selectAll().deleteSelection().run()
    })
    await act(() => flushPendingEdits())
    expect(screen.getByText(line(en.manuscript.words, '0'))).toBeVisible()
    expect(screen.getByText(line(e.characters, '0'))).toBeVisible()
    expect(screen.getByText(line(e.session, '3'))).toBeVisible()
    expect(screen.getByText(line(e.today, '3'))).toBeVisible()
  })

  it('names the daily goal when one is set', async () => {
    api.library.greet({ dailyGoal: 1500 })
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    expect(await screen.findByText(line(e.todayOfGoal, '0', '1,500'))).toBeVisible()
  })

  it('keeps only the word count and time of a save on the chapter', async () => {
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    await replace(await editorFor('First'), 'one')
    await act(() => flushPendingEdits())
    await waitFor(() => expect(useManuscriptStore.getState().items?.[0].wordCount).toBe(1))
    expect(useManuscriptStore.getState().items?.[0]).not.toHaveProperty('gained')
    expect(useManuscriptStore.getState().items?.[0]).not.toHaveProperty('wordsToday')
  })

  it('shows them in Arabic', async () => {
    api.library.greet({ dailyGoal: 1500 })
    applyLanguage('ar')
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    expect(
      await screen.findByText(
        line(ar.editor.todayOfGoal, (0).toLocaleString('ar'), (1500).toLocaleString('ar'))
      )
    ).toBeVisible()
  })
})

describe('the numbers above the whole book', () => {
  it('shows the session and today there', async () => {
    api.library.state.wordsToday = 10
    openWorkspace(api, '/project/p1/manuscript/book')
    const editor = await editorFor('First')
    expect(await screen.findByText(line(e.today, '10'))).toBeVisible()
    await replace(editor, 'one two')
    await act(() => flushPendingEdits())
    expect(screen.getByText(line(e.session, '2'))).toBeVisible()
    expect(screen.getByText(line(e.today, '12'))).toBeVisible()
    expect(screen.queryByText(line(e.characters, '7'))).not.toBeInTheDocument()
  })
})
