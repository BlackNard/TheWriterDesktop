import { WriterError } from '@shared/ipc'
import type { Task } from '@shared/types'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useOutlineStore } from '../../state/outlineStore'
import { useTasksStore } from '../../state/tasksStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { held, named, openWorkspace } from '../../workspace/testWorkspace'

const s = en.tasks
let api: ReturnType<typeof fakeApi>

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })
})

afterEach(() => {
  resetSaves()
  useTasksStore.getState().reset()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
  useOutlineStore.getState().reset()
})

async function open() {
  const user = openWorkspace(api, '/project/p1/manuscript')
  const toggle = await screen.findByRole('button', { name: s.title })
  await user.click(toggle)
  const panel = await screen.findByRole('complementary', { name: s.title })
  const box = within(panel).getByRole('textbox', { name: s.new })
  return { user, panel, box, toggle }
}

const rows = (panel: HTMLElement) =>
  within(panel)
    .queryAllByRole('listitem')
    .map((row) => within(row).getByRole<HTMLTextAreaElement>('textbox').value)

const row = (panel: HTMLElement, number: number) =>
  within(panel).getByRole('textbox', { name: s.edit.replace('{{number}}', String(number)) })

const stored = async () => (await api.tasks.list('p1')).map((task) => [task.text, task.done])

const failure = () => new WriterError('internal', 'disk full')

const close = () => act(() => flushPendingEdits())

describe('the to-do panel', () => {
  it('stays away until asked for', async () => {
    const { user, toggle, box, panel } = await open()
    expect(box).toHaveFocus()
    expect(await within(panel).findByText(s.none)).toBeVisible()
    await user.click(toggle)
    expect(screen.queryByRole('complementary', { name: s.title })).not.toBeInTheDocument()
  })

  it('adds with Enter and keeps the field ready', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'Check the tides{Enter}')
    await waitFor(() => expect(rows(panel)).toEqual(['Check the tides']))
    expect(box).toHaveValue('')
    await user.type(box, '   {Enter}')
    expect(api.tasks.add).toHaveBeenCalledTimes(1)
  })

  it('moves a ticked to-do below the open ones and back', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await user.type(box, 'two{Enter}')
    await waitFor(() => expect(rows(panel)).toEqual(['one', 'two']))
    const tick = () => within(panel).getByRole('checkbox', { name: s.done.replace('{{text}}', 'one') })
    await user.click(tick())
    await waitFor(() => expect(rows(panel)).toEqual(['two', 'one']))
    expect(tick()).toBeChecked()
    expect(tick()).toHaveFocus()
    expect(await stored()).toEqual([['two', false], ['one', true]])
    await user.click(tick())
    await waitFor(() => expect(rows(panel)).toEqual(['one', 'two']))
  })

  it('edits in place and saves on leaving the field', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    await user.type(row(panel, 1), ' more')
    await user.tab()
    await waitFor(async () => expect(await stored()).toEqual([['one more', false]]))
  })

  it('does not break a to-do into lines', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    await user.type(row(panel, 1), '{Enter}')
    expect(row(panel, 1)).toHaveValue('one')
    expect(row(panel, 1)).not.toHaveFocus()
  })

  it('brings back the text when a to-do is left empty', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    await user.clear(row(panel, 1))
    await user.tab()
    await waitFor(() => expect(row(panel, 1)).toHaveValue('one'))
    expect(await stored()).toEqual([['one', false]])
  })

  it('saves an edit still being typed when the window closes', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    await user.type(row(panel, 1), ' two')
    await close()
    expect(await stored()).toEqual([['one two', false]])
  })

  it('keeps an edit that cannot be saved, also across closing the panel', async () => {
    const { user, box, panel, toggle } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    api.tasks.update.mockRejectedValue(failure())
    await user.type(row(panel, 1), ' two')
    await user.click(toggle)
    await expect(close()).rejects.toThrow('disk full')
    await user.click(toggle)
    const again = await screen.findByRole('complementary', { name: s.title })
    await waitFor(() => expect(rows(again)).toEqual(['one two']))
  })

  it('deletes only after asking', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    await user.click(within(panel).getByRole('button', { name: s.delete.replace('{{text}}', 'one') }))
    const dialog = within(screen.getByRole('dialog'))
    expect(api.tasks.remove).not.toHaveBeenCalled()
    await user.click(dialog.getByRole('button', { name: en.common.delete }))
    await waitFor(() => expect(rows(panel)).toEqual([]))
    expect(await stored()).toEqual([])
  })

  it('keeps a to-do not yet added while other things are looked at', async () => {
    const { user, box, toggle } = await open()
    await user.type(box, 'half a thought')
    await user.click(screen.getByRole('button', { name: en.search.title }))
    await user.click(toggle)
    expect(await screen.findByRole('textbox', { name: s.new })).toHaveValue('half a thought')
    await user.click(screen.getByRole('link', { name: named(en.manuscript.write, 'First') }))
    await user.click(await screen.findByRole('link', { name: en.editor.back }))
    expect(await screen.findByRole('textbox', { name: s.new })).toHaveValue('half a thought')
    expect(api.tasks.add).not.toHaveBeenCalled()
  })

  it('adds a to-do not yet added when the window closes', async () => {
    const { user, box, toggle } = await open()
    await user.type(box, 'typed, never entered')
    await user.click(toggle)
    await close()
    expect(await stored()).toEqual([['typed, never entered', false]])
    await close()
    expect(api.tasks.add).toHaveBeenCalledTimes(1)
  })

  it('keeps the text and says so when adding fails, and closing waits for it', async () => {
    api.tasks.add.mockRejectedValueOnce(failure()).mockRejectedValueOnce(failure())
    const { user, box, panel } = await open()
    await user.type(box, 'precious{Enter}')
    expect(await within(panel).findByText(s.notAdded)).toBeVisible()
    expect(box).toHaveValue('precious')
    await expect(close()).rejects.toThrow('disk full')
    expect(box).toHaveValue('precious')
    await close()
    expect(await stored()).toEqual([['precious', false]])
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('stops saying a to-do could not be added once it is added', async () => {
    api.tasks.add.mockRejectedValueOnce(failure())
    const { user, box, panel } = await open()
    await user.type(box, 'later{Enter}')
    expect(await within(panel).findByText(s.notAdded)).toBeVisible()
    await close()
    expect(await stored()).toEqual([['later', false]])
    await waitFor(() => expect(within(panel).queryByText(s.notAdded)).not.toBeInTheDocument())
  })

  it('does not hold the window open for a to-do of a novel that is gone', async () => {
    api.tasks.add.mockRejectedValue(new WriterError('not_found', 'Unknown project'))
    const { user, box } = await open()
    await user.type(box, 'orphan')
    await close()
    expect(box).toHaveValue('')
    await close()
    expect(api.tasks.add).toHaveBeenCalledTimes(1)
  })

  it('adds once when closing while an add runs, and keeps what is typed meanwhile', async () => {
    const gate = held<void>()
    const real = api.tasks.add.getMockImplementation()!
    api.tasks.add.mockImplementationOnce(async (projectId, text): Promise<Task> => {
      await gate.promise
      return real(projectId, text)
    })
    const { user, box } = await open()
    await user.type(box, 'first{Enter}')
    await user.type(box, ' second')
    let closed!: Promise<void>
    act(() => {
      closed = flushPendingEdits()
    })
    await act(async () => {
      gate.release()
      await closed
    })
    expect(await stored()).toEqual([
      ['first', false],
      ['second', false]
    ])
    expect(box).toHaveValue('')
  })

  it('says when a tick cannot be saved', async () => {
    const { user, box, panel } = await open()
    await user.type(box, 'one{Enter}')
    await waitFor(() => expect(rows(panel)).toHaveLength(1))
    api.tasks.update.mockRejectedValueOnce(failure())
    await user.click(within(panel).getByRole('checkbox'))
    expect(await within(panel).findByText(s.failed)).toBeVisible()
    expect(within(panel).getByRole('checkbox')).not.toBeChecked()
  })

  it('offers to try again when the list cannot be loaded', async () => {
    api.tasks.list.mockRejectedValueOnce(failure())
    const { user, panel } = await open()
    expect(await within(panel).findByRole('alert')).toHaveTextContent(s.loadFailed)
    await user.click(within(panel).getByRole('button', { name: en.common.retry }))
    expect(await within(panel).findByText(s.none)).toBeVisible()
  })

  it('reads in Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(await screen.findByRole('button', { name: ar.tasks.title }))
    expect(await screen.findByRole('textbox', { name: ar.tasks.new })).toHaveAttribute('dir', 'auto')
  })
})
