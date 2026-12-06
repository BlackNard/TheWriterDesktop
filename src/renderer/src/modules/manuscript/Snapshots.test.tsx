import { WriterError } from '@shared/ipc'
import type { DocNode, Restored } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, screen, waitFor, within } from '@testing-library/react'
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
import { held, named, openWorkspace } from '../../workspace/testWorkspace'

const e = en.editor
const s = en.snapshots
let api: ReturnType<typeof fakeApi>
let first: string

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  first = (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })).id
  await api.manuscript.saveBody(first, doc('Old harbour'))
  api.manuscript.saveBody.mockClear()
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  applyLanguage('en')
})

async function editorFor(name: string): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(e.text, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

const replace = (editor: Editor, text: string) =>
  act(() => {
    editor.chain().selectAll().insertContent(text).run()
  })

const stored = async (id = first) => JSON.stringify((await api.manuscript.get(id)).body)

async function open() {
  const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
  const editor = await editorFor('First')
  await user.click(screen.getByRole('button', { name: s.title }))
  const panel = await screen.findByRole('complementary', { name: s.title })
  return { user, editor, panel }
}

type Page = Awaited<ReturnType<typeof open>>

const entries = (panel: HTMLElement) => within(panel).queryAllByRole('listitem')

async function entry(panel: HTMLElement, name: string) {
  return within(
    await waitFor(() => {
      const found = entries(panel).find((item) => within(item).queryByText(name))
      expect(found).toBeDefined()
      return found!
    })
  )
}

async function take({ user, panel }: Page, name: string) {
  await user.type(within(panel).getByRole('textbox', { name: s.name }), name)
  await user.click(within(panel).getByRole('button', { name: s.take }))
  return entry(panel, name)
}

async function ask({ user, panel }: Page, name: string, button: string) {
  await user.click((await entry(panel, name)).getByRole('button', { name: button }))
  return within(await screen.findByRole('dialog'))
}

async function restore(page: Page, name: string) {
  const dialog = await ask(page, name, s.restore)
  await page.user.click(dialog.getByRole('button', { name: s.restore }))
}

const failSaving = () =>
  api.manuscript.saveBody.mockRejectedValue(new WriterError('internal', 'disk full'))

function holdRestore() {
  const gate = held<void>()
  const real = api.snapshots.restore.getMockImplementation()!
  api.snapshots.restore.mockImplementationOnce(async (id): Promise<Restored> => {
    await gate.promise
    return real(id)
  })
  return gate
}

describe('the snapshots panel', () => {
  it('stays away until asked for', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: s.title }))
    expect(screen.queryByRole('complementary', { name: s.title })).not.toBeInTheDocument()
  })

  it('takes a named snapshot of the text as typed a moment ago', async () => {
    const page = await open()
    expect(await within(page.panel).findByText(s.none)).toBeVisible()
    await replace(page.editor, 'one two three')
    const taken = await take(page, 'Calm')
    expect(taken.getByText(named(en.manuscript.words, '').replace('{{number}}', '3'))).toBeVisible()
    expect(JSON.stringify((await api.snapshots.get('snapshot-1')).body)).toContain('one two three')
    expect(within(page.panel).getByRole('textbox', { name: s.name })).toHaveValue('')
  })

  it('names a snapshot after the moment when no name is given', async () => {
    const page = await open()
    await page.user.click(within(page.panel).getByRole('button', { name: s.take }))
    await waitFor(() => expect(entries(page.panel)).toHaveLength(1))
    expect(api.snapshots.create.mock.calls[0][1]).toMatch(/\d{4}/)
  })

  it('takes nothing and keeps the name when the text cannot be saved', async () => {
    const page = await open()
    failSaving()
    await replace(page.editor, 'unsaved words')
    const name = within(page.panel).getByRole('textbox', { name: s.name })
    await page.user.type(name, 'Calm')
    await page.user.click(within(page.panel).getByRole('button', { name: s.take }))
    expect(await within(page.panel).findByText(s.notTaken)).toBeVisible()
    expect(api.snapshots.create).not.toHaveBeenCalled()
    expect(name).toHaveValue('Calm')
    expect(page.editor.getText()).toBe('unsaved words')
  })

  it('keeps the name when the snapshot itself fails', async () => {
    const page = await open()
    api.snapshots.create.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const name = within(page.panel).getByRole('textbox', { name: s.name })
    await page.user.type(name, 'Calm{Enter}')
    expect(await within(page.panel).findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(name).toHaveValue('Calm')
  })

  it('previews a snapshot read-only in the direction of the chapter', async () => {
    await api.manuscript.update(first, { direction: 'rtl' })
    const page = await open()
    const taken = await take(page, 'Calm')
    await replace(page.editor, 'Changed')
    await page.user.click(taken.getByRole('button', { name: s.preview }))
    const dialog = await screen.findByRole('dialog', { name: 'Calm' })
    const text = within(dialog).getByText('Old harbour')
    expect(text.closest('[contenteditable]')).toHaveAttribute('contenteditable', 'false')
    expect(text.closest('[dir]')).toHaveAttribute('dir', 'rtl')
    await page.user.click(within(dialog).getByRole('button', { name: s.closePreview }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(page.editor.getText()).toBe('Changed')
  })

  it('opens a preview at its beginning rather than at the button below the text', async () => {
    const page = await open()
    const taken = await take(page, 'Calm')
    await page.user.click(taken.getByRole('button', { name: s.preview }))
    const dialog = await screen.findByRole('dialog', { name: 'Calm' })
    expect(dialog).toHaveFocus()
    await page.user.tab()
    expect(within(dialog).getByRole('button', { name: s.closePreview })).toHaveFocus()
  })

  it('drops an old failure once a later action works', async () => {
    const page = await open()
    await take(page, 'Calm')
    const preview = async () =>
      page.user.click((await entry(page.panel, 'Calm')).getByRole('button', { name: s.preview }))
    const failed = () => within(page.panel).queryByRole('alert')

    api.snapshots.get.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await preview()
    await waitFor(() => expect(failed()).toBeInTheDocument())
    await take(page, 'Second')
    expect(failed()).not.toBeInTheDocument()

    api.snapshots.create.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await page.user.click(within(page.panel).getByRole('button', { name: s.take }))
    await waitFor(() => expect(failed()).toBeInTheDocument())
    await preview()
    const dialog = await screen.findByRole('dialog', { name: 'Calm' })
    await page.user.click(within(dialog).getByRole('button', { name: s.closePreview }))
    expect(failed()).not.toBeInTheDocument()

    api.snapshots.create.mockRejectedValueOnce(new WriterError('internal', 'x'))
    await page.user.click(within(page.panel).getByRole('button', { name: s.take }))
    await waitFor(() => expect(failed()).toBeInTheDocument())
    await restore(page, 'Calm')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(failed()).not.toBeInTheDocument()
  })

  it('deletes a snapshot only after asking', async () => {
    const page = await open()
    await take(page, 'Calm')
    let dialog = await ask(page, 'Calm', en.common.delete)
    await page.user.click(dialog.getByRole('button', { name: en.common.cancel }))
    expect(api.snapshots.remove).not.toHaveBeenCalled()
    dialog = await ask(page, 'Calm', en.common.delete)
    await page.user.click(dialog.getByRole('button', { name: en.common.delete }))
    expect(await within(page.panel).findByText(s.none)).toBeVisible()
  })

  it('speaks Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    await screen.findByRole('textbox', { name: named(ar.editor.text, 'First') })
    await user.click(screen.getByRole('button', { name: ar.snapshots.title }))
    expect(await screen.findByText(ar.snapshots.none)).toBeVisible()
  })
})

describe('restoring', () => {
  it('keeps pending typing in a Before restore snapshot and shows the old text', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'typed a moment ago')
    await restore(page, 'Calm')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const editor = await editorFor('First')
    expect(editor).not.toBe(page.editor)
    expect(editor.getText()).toBe('Old harbour')
    expect(editor.isEditable).toBe(true)
    await entry(page.panel, s.beforeRestore)
    expect(JSON.stringify((await api.snapshots.get('snapshot-2')).body)).toContain(
      'typed a moment ago'
    )
    await act(() => flushPendingEdits())
    expect(await stored()).toContain('Old harbour')
  })

  it('saves what is typed after a restore on top of the restored text', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'newer')
    await restore(page, 'Calm')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const editor = await editorFor('First')
    await act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' at dawn')
    })
    await act(() => flushPendingEdits())
    expect(await stored()).toContain('Old harbour at dawn')
  })

  it('can be undone once', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'newer words')
    expect(within(page.panel).queryByRole('button', { name: s.undo })).not.toBeInTheDocument()
    await restore(page, 'Calm')
    await page.user.click(await within(page.panel).findByRole('button', { name: s.undo }))
    const dialog = within(await screen.findByRole('dialog', { name: s.undoTitle }))
    await page.user.click(dialog.getByRole('button', { name: s.undo }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await editorFor('First')).getText()).toBe('newer words')
    expect(await stored()).toContain('newer words')
    expect(within(page.panel).queryByRole('button', { name: s.undo })).not.toBeInTheDocument()
  })

  it('does nothing when the pending text cannot be saved', async () => {
    const page = await open()
    await take(page, 'Calm')
    failSaving()
    await replace(page.editor, 'unsaved words')
    await restore(page, 'Calm')
    expect(await within(page.panel).findByText(s.notRestored)).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.snapshots.restore).not.toHaveBeenCalled()
    expect(page.editor.isDestroyed).toBe(false)
    expect(page.editor.isEditable).toBe(true)
    expect(page.editor.getText()).toBe('unsaved words')
  })

  it('leaves the editor as it was when the restore fails', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'newer')
    api.snapshots.restore.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const dialog = await ask(page, 'Calm', s.restore)
    await page.user.click(dialog.getByRole('button', { name: s.restore }))
    expect(await dialog.findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(page.editor.isEditable).toBe(true)
    expect(page.editor.getText()).toBe('newer')
  })

  it('refuses a snapshot this version cannot read', async () => {
    const page = await open()
    await take(page, 'Calm')
    api.snapshots.get.mockResolvedValue({
      ...(await api.snapshots.get('snapshot-1')),
      body: { type: 'doc', content: [{ type: 'mystery' }] }
    })
    const dialog = await ask(page, 'Calm', s.restore)
    await page.user.click(dialog.getByRole('button', { name: s.restore }))
    expect(await within(page.panel).findByText(e.unreadable)).toBeVisible()
    expect(api.snapshots.restore).not.toHaveBeenCalled()
  })

  it('lets nothing from the old editor be saved while it runs', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'newer')
    const gate = holdRestore()
    await restore(page, 'Calm')
    await waitFor(() => expect(api.snapshots.restore).toHaveBeenCalled())
    expect(page.editor.isEditable).toBe(false)
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: en.common.cancel })).toBeDisabled()
    await page.user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeVisible()
    await replace(page.editor, 'stale text')
    api.manuscript.saveBody.mockClear()
    await act(async () => gate.release())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await act(() => flushPendingEdits())
    expect(api.manuscript.saveBody).not.toHaveBeenCalled()
    expect(await stored()).toContain('Old harbour')
  })

  it('holds the window open until it has finished, even when it fails', async () => {
    const page = await open()
    await take(page, 'Calm')
    const gate = holdRestore()
    await restore(page, 'Calm')
    await waitFor(() => expect(api.snapshots.restore).toHaveBeenCalled())
    let closed = false
    const closing = flushPendingEdits().then(() => {
      closed = true
    })
    await act(async () => {})
    expect(closed).toBe(false)
    await act(async () => {
      gate.fail(new WriterError('internal', 'x'))
      await closing
    })
    expect(closed).toBe(true)
  })

  it('shows the restored text to a writer who left and came back while it ran', async () => {
    const page = await open()
    await take(page, 'Calm')
    await replace(page.editor, 'newer')
    const gate = holdRestore()
    await restore(page, 'Calm')
    await waitFor(() => expect(api.snapshots.restore).toHaveBeenCalled())
    await page.user.click(screen.getByRole('link', { name: e.back }))
    await page.user.click(
      await screen.findByRole('link', { name: named(en.manuscript.write, 'First') })
    )
    await act(async () => {})
    expect(screen.queryByRole('textbox', { name: named(e.text, 'First') })).not.toBeInTheDocument()
    await act(async () => gate.release())
    expect((await editorFor('First')).getText()).toBe('Old harbour')
  })

  it('works on the free writing page', async () => {
    const free = await api.manuscript.freePage('p1')
    await api.manuscript.saveBody(free.id, doc('Loose words'))
    const user = openWorkspace(api, '/project/p1/manuscript/free')
    const before = await editorFor(en.free.title)
    await user.click(screen.getByRole('button', { name: s.title }))
    const panel = await screen.findByRole('complementary', { name: s.title })
    const page = { user, editor: before, panel }
    await take(page, 'Loose')
    await replace(before, 'other')
    await restore(page, 'Loose')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await editorFor(en.free.title)).getText()).toBe('Loose words')
    await user.click(screen.getByRole('button', { name: e.rightToLeft }))
    expect((await editorFor(en.free.title)).getText()).toBe('Loose words')
  })
})
