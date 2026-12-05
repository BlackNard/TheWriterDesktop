import { WriterError } from '@shared/ipc'
import type { Editor } from '@tiptap/core'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setApi } from '../../api'
import { SprintWatcher } from '../../components/SprintWatcher'
import { applyLanguage, i18n } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { queueSave, resetSaves } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useProjectsStore } from '../../state/projectsStore'
import { useSprintStore } from '../../state/sprintStore'
import { useToasts } from '../../state/toasts'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { useWritingStore } from '../../state/writingStore'
import { fakeApi, fakeProject } from '../../testApi'
import { named, openWorkspace } from '../../workspace/testWorkspace'

const s = en.sprint
const START = new Date('2026-12-05T10:00:00.000Z')
let api: ReturnType<typeof fakeApi>
let first: string
let other: string

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(START)
  api = fakeApi([fakeProject('p1', 'One'), fakeProject('p2', 'Two')])
  setApi(api)
  first = (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })).id
  other = (await api.manuscript.create('p2', { typeKey: 'chapter', parentId: null, title: 'Other' })).id
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  resetSaves()
  useSprintStore.getState().reset()
  useToasts.getState().clear()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  applyLanguage('en')
})

async function editorFor(name: string, template = en.editor.text): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(template, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

const watch = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <SprintWatcher />
    </I18nextProvider>
  )

async function open(path = `/project/p1/manuscript/${first}`, name = 'First') {
  const user = openWorkspace(api, path)
  const editor = await editorFor(name)
  return { user, editor }
}

const type = (editor: Editor, text: string) =>
  act(() => {
    editor.chain().focus('end').insertContent(text).run()
  })

const toggle = () => screen.getByRole('button', { name: s.title })
const panel = () => screen.queryByRole('complementary', { name: s.title })
const status = () => screen.queryByRole('group', { name: s.title })
const shown = () => [...status()!.querySelectorAll(':scope > span')].map((part) => part.textContent)
const results = () =>
  within(panel()!)
    .queryAllByRole('listitem')
    .map((item) => item.firstElementChild!.textContent)
const toasts = () => useToasts.getState().toasts.map((toast) => toast.message)
const field = (name: string) => within(panel()!).getByRole('textbox', { name })
const begin = () => within(panel()!).getByRole('button', { name: s.start })
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const words = (count: number) => s.words.replace('{{words}}', String(count))
const finished = (count: number) => s.finished.replace('{{words}}', String(count))

type User = ReturnType<typeof openWorkspace>

async function start(user: User, minutes = '1', target = '') {
  await user.click(toggle())
  await user.clear(field(s.minutes))
  await user.type(field(s.minutes), minutes)
  if (target) await user.type(field(s.target), target)
  await user.click(begin())
  await waitFor(() => expect(status()).toBeInTheDocument())
}

describe('the sprint panel', () => {
  it('stays away until asked for, offering 15 minutes and no target', async () => {
    const { user } = await open()
    expect(panel()).not.toBeInTheDocument()
    expect(status()).not.toBeInTheDocument()
    await user.click(toggle())
    expect(toggle()).toHaveAttribute('aria-pressed', 'true')
    expect(field(s.minutes)).toHaveValue('15')
    expect(field(s.target)).toHaveValue('')
    expect(await within(panel()!).findByText(s.none)).toBeVisible()
    await user.click(toggle())
    expect(panel()).not.toBeInTheDocument()
  })

  it('is the only panel open', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: en.snapshots.title }))
    await user.click(toggle())
    expect(screen.getAllByRole('complementary')).toEqual([panel()])
  })

  it('starts a sprint, then gets out of the way of the writing', async () => {
    const { user, editor } = await open()
    await start(user, '15')
    expect(api.sprints.start).toHaveBeenCalledWith('p1', { minutes: 15, targetWords: 0 })
    expect(panel()).not.toBeInTheDocument()
    expect(shown()).toEqual([`${s.left} 15:00`, words(0)])
    await waitFor(() => expect(editor.view.dom).toHaveFocus())
  })

  it('takes Arabic digits and shows the target', async () => {
    const { user } = await open()
    await start(user, '٢٠', '١٠٠')
    expect(api.sprints.start).toHaveBeenCalledWith('p1', { minutes: 20, targetWords: 100 })
    expect(shown()[1]).toBe(s.wordsOfTarget.replace('{{words}}', '0').replace('{{target}}', '100'))
  })

  it.each([
    ['0', '', s.minutesProblem],
    ['181', '', s.minutesProblem],
    ['soon', '', s.minutesProblem],
    ['5', '100001', s.targetProblem],
    ['5', 'many', s.targetProblem]
  ])('refuses %s minutes with target "%s"', async (minutes, target, problem) => {
    const { user } = await open()
    await user.click(toggle())
    await user.clear(field(s.minutes))
    await user.type(field(s.minutes), minutes)
    if (target) await user.type(field(s.target), target)
    await user.click(begin())
    expect(within(panel()!).getByRole('alert')).toHaveTextContent(problem)
    expect(api.sprints.start).not.toHaveBeenCalled()
  })

  it('saves what was typed before starting, so it is not counted', async () => {
    const { user, editor } = await open()
    await type(editor, 'typed before the sprint')
    await start(user)
    expect(api.manuscript.saveBody.mock.invocationCallOrder[0]).toBeLessThan(
      api.sprints.start.mock.invocationCallOrder[0]
    )
    await act(() => useSprintStore.getState().finish())
    expect(toasts()).toEqual([finished(0)])
  })

  it('does not start while text cannot be saved', async () => {
    api.manuscript.saveBody.mockRejectedValue(new WriterError('internal', 'disk full'))
    const { user, editor } = await open()
    await type(editor, 'stuck')
    await user.click(toggle())
    await user.click(begin())
    expect(await within(panel()!).findByRole('alert')).toHaveTextContent(s.notStarted)
    expect(api.sprints.start).not.toHaveBeenCalled()
  })

  it('says when starting fails and keeps what was entered', async () => {
    api.sprints.start.mockRejectedValueOnce(new WriterError('internal', 'broken'))
    const { user } = await open()
    await user.click(toggle())
    await user.clear(field(s.minutes))
    await user.type(field(s.minutes), '25')
    await user.click(begin())
    expect(await within(panel()!).findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(field(s.minutes)).toHaveValue('25')
    expect(status()).not.toBeInTheDocument()
  })

  it('shows a sprint that is already running when another is refused', async () => {
    const { user } = await open()
    await user.click(toggle())
    await api.sprints.start('p2', { minutes: 5, targetWords: 0 })
    await user.click(begin())
    expect(await within(panel()!).findByText(s.running)).toBeVisible()
    expect(status()).toBeInTheDocument()
  })

  it('offers to try again when the results cannot be loaded', async () => {
    api.sprints.list.mockRejectedValueOnce(new WriterError('internal', 'broken'))
    const { user } = await open()
    await user.click(toggle())
    expect(await within(panel()!).findByRole('alert')).toHaveTextContent(s.loadFailed)
    await user.click(within(panel()!).getByRole('button', { name: en.common.retry }))
    expect(await within(panel()!).findByText(s.none)).toBeVisible()
  })
})

describe('a running sprint', () => {
  it('counts down and counts the words as they are saved', async () => {
    const { user, editor } = await open()
    await start(user, '2')
    await pass(61_000)
    expect(shown()[0]).toBe(`${s.left} 0:59`)
    await type(editor, 'three new words')
    await pass(1000)
    await waitFor(() => expect(shown()[1]).toBe(words(3)))
  })

  it('stops after saving what was just typed, and shows the result', async () => {
    const { user, editor } = await open()
    await start(user, '5', '10')
    await type(editor, 'four quick new words')
    await user.click(within(status()!).getByRole('button', { name: s.stop }))
    await waitFor(() => expect(status()).not.toBeInTheDocument())
    expect(toasts()).toEqual([s.finishedOfTarget.replace('{{words}}', '4').replace('{{target}}', '10')])
    await user.click(toggle())
    await waitFor(() =>
      expect(results()).toEqual([
        s.wordsOfTarget.replace('{{words}}', '4').replace('{{target}}', '10')
      ])
    )
    expect(within(panel()!).getByText(s.length.replace('{{number}}', '5'))).toBeVisible()
  })

  it('adds the result to an open panel', async () => {
    const { user } = await open()
    await start(user)
    await user.click(toggle())
    expect(within(panel()!).getByText(s.running)).toBeVisible()
    expect(within(panel()!).queryByRole('textbox')).not.toBeInTheDocument()
    await user.click(within(status()!).getByRole('button', { name: s.stop }))
    await waitFor(() => expect(results()).toEqual([words(0)]))
    expect(field(s.minutes)).toBeVisible()
  })

  it('stays and says so when it cannot be stopped', async () => {
    const { user } = await open()
    await start(user)
    api.sprints.finish.mockRejectedValueOnce(new WriterError('internal', 'broken'))
    await user.click(within(status()!).getByRole('button', { name: s.stop }))
    expect(await within(status()!).findByRole('alert')).toHaveTextContent(s.stopFailed)
    expect(toasts()).toEqual([])
    await user.click(within(status()!).getByRole('button', { name: s.stop }))
    await waitFor(() => expect(status()).not.toBeInTheDocument())
  })

  it('is stopped once however often it is asked', async () => {
    const { user } = await open()
    await start(user)
    await act(() =>
      Promise.all([useSprintStore.getState().finish(), useSprintStore.getState().finish()])
    )
    expect(api.sprints.finish).toHaveBeenCalledTimes(1)
    expect(toasts()).toEqual([finished(0)])
  })

  it('stays in sight while focused on the page', async () => {
    const { user } = await open()
    await start(user)
    await user.click(screen.getByRole('button', { name: en.editor.focusMode }))
    expect(status()).toBeVisible()
  })

  it('shows on the pages of another novel, the whole book and free writing', async () => {
    await api.sprints.start('p1', { minutes: 5, targetWords: 0 })
    watch()
    const { editor } = await open(`/project/p2/manuscript/${other}`, 'Other')
    await waitFor(() => expect(status()).toBeInTheDocument())
    await type(editor, 'words elsewhere')
    await pass(1000)
    await waitFor(() => expect(api.manuscript.saveBody).toHaveBeenCalled())
    expect(shown()[1]).toBe(words(0))
  })

  it.each(['book', 'free'])('shows on the %s page', async (page) => {
    await api.sprints.start('p1', { minutes: 5, targetWords: 0 })
    watch()
    openWorkspace(api, `/project/p1/manuscript/${page}`)
    await waitFor(() => expect(status()).toBeInTheDocument())
    expect(within(status()!).getByRole('button', { name: s.stop })).toBeEnabled()
  })
})

describe('the sprint watcher', () => {
  it('ends the sprint when the time is up, with what was typed saved first', async () => {
    watch()
    const { user, editor } = await open()
    await start(user)
    await pass(59_000)
    await type(editor, 'last second words')
    await user.click(screen.getByRole('link', { name: en.editor.back }))
    expect(api.sprints.finish).not.toHaveBeenCalled()
    await pass(1500)
    await waitFor(() => expect(toasts()).toEqual([finished(3)]))
    expect(api.sprints.finish).toHaveBeenCalledTimes(1)
  })

  it('saves pending changes before it finishes', async () => {
    await api.sprints.start('p1', { minutes: 1, targetWords: 0 })
    watch()
    await waitFor(() => expect(useSprintStore.getState().sprint).not.toBeNull())
    const save = vi.fn(async () => undefined)
    queueSave('pending', 'words', save)
    vi.setSystemTime(START.getTime() + 60_000)
    await pass(1000)
    await waitFor(() => expect(api.sprints.finish).toHaveBeenCalled())
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(
      api.sprints.finish.mock.invocationCallOrder[0]
    )
  })

  it('finishes at once a sprint whose time passed while it was away', async () => {
    await api.sprints.start('p1', { minutes: 1, targetWords: 0 })
    vi.setSystemTime(START.getTime() + 3_600_000)
    watch()
    await waitFor(() => expect(toasts()).toEqual([finished(0)]))
  })

  it('records the result even when text cannot be saved', async () => {
    await api.sprints.start('p1', { minutes: 1, targetWords: 0 })
    queueSave('stuck', 'words', async () => {
      throw new WriterError('internal', 'disk full')
    })
    vi.setSystemTime(START.getTime() + 60_000)
    watch()
    await waitFor(() => expect(toasts()).toEqual([finished(0)]))
  })

  it('tries again a little later when finishing fails', async () => {
    await api.sprints.start('p1', { minutes: 1, targetWords: 0 })
    api.sprints.finish.mockRejectedValueOnce(new WriterError('internal', 'broken'))
    vi.setSystemTime(START.getTime() + 60_000)
    watch()
    await waitFor(() => expect(api.sprints.finish).toHaveBeenCalledTimes(1))
    await pass(2000)
    expect(api.sprints.finish).toHaveBeenCalledTimes(1)
    await pass(4000)
    await waitFor(() => expect(toasts()).toEqual([finished(0)]))
  })

  it('lets go quietly of a sprint that is gone', async () => {
    await api.sprints.start('p1', { minutes: 1, targetWords: 0 })
    api.sprints.finish.mockRejectedValueOnce(new WriterError('not_found', 'gone'))
    vi.setSystemTime(START.getTime() + 60_000)
    watch()
    await waitFor(() => expect(api.sprints.finish).toHaveBeenCalled())
    await waitFor(() => expect(useSprintStore.getState().sprint).toBeNull())
    expect(toasts()).toEqual([])
  })

  it('looks again after a novel is deleted', async () => {
    await act(() => useSprintStore.getState().load())
    await act(() => useProjectsStore.getState().remove('p2'))
    await waitFor(() => expect(api.sprints.current).toHaveBeenCalledTimes(2))
  })
})

describe('the sprint in Arabic', () => {
  it('reads in Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    await editorFor('First', ar.editor.text)
    await user.click(screen.getByRole('button', { name: ar.sprint.title }))
    const aside = screen.getByRole('complementary', { name: ar.sprint.title })
    await user.click(within(aside).getByRole('button', { name: ar.sprint.start }))
    const group = await screen.findByRole('group', { name: ar.sprint.title })
    expect(group).toHaveTextContent(ar.sprint.left)
    expect(within(group).getByRole('button', { name: ar.sprint.stop })).toBeVisible()
  })
})
