import { WriterError } from '@shared/ipc'
import type { Novel, Project } from '@shared/types'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setApi } from '../api'
import { applyLanguage, i18n } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { useLibraryStore } from '../state/libraryStore'
import { useManuscriptStore } from '../state/manuscriptStore'
import { useProjectsStore } from '../state/projectsStore'
import { fakeApi, fakeProject } from '../testApi'
import { LibraryScreen } from './LibraryScreen'

const novel = fakeProject('a', 'The Long Road')
const blank = fakeProject('b', 'دفتر', { blueprintId: 'blank' })

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  useProjectsStore.setState({ projects: [], loaded: false })
  useLibraryStore.setState({ overview: null })
  useManuscriptStore.getState().reset()
})

afterEach(() => {
  vi.useRealTimers()
  applyLanguage('en')
})

function OpenedProject() {
  return <p>opened {useParams().projectId}</p>
}

function Path() {
  return <span data-testid="path">{useLocation().pathname}</span>
}

const currentPath = () => screen.getByTestId('path').textContent
const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, String(value)), text)

function open(projects: Project[] = [], prepare?: (fake: ReturnType<typeof fakeApi>) => void) {
  api = fakeApi([...projects])
  prepare?.(api)
  setApi(api)
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<LibraryScreen />} />
          <Route path="/project/:projectId" element={<OpenedProject />} />
          <Route path="/project/:projectId/:moduleId/:itemId" element={<p>a chapter</p>} />
        </Routes>
        <Path />
      </MemoryRouter>
    </I18nextProvider>
  )
  return user
}

function held<T>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const withTitle = (template: string, title: string) => template.replace('{{title}}', title)
const titleField = () => screen.getByRole('textbox', { name: en.newProject.titleLabel })

async function openNewProject(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: en.library.createFirst }))
  return screen.getByRole('dialog', { name: en.newProject.heading })
}

describe('library', () => {
  it('prompts for the first project when empty', async () => {
    open()
    expect(await screen.findByText(en.library.emptyTitle)).toBeInTheDocument()
    expect(button(en.library.createFirst)).toBeInTheDocument()
  })

  it('shows a card for every novel and counts them', async () => {
    open([novel, blank])
    expect(await screen.findByText('The Long Road')).toBeInTheDocument()
    expect(screen.getByText('دفتر')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: en.library.novels })).toBeVisible()
    expect(screen.getByText('2')).toBeVisible()
  })

  it('opens a project from its card', async () => {
    const user = open([novel])
    await user.click(await screen.findByRole('button', { name: /^The Long Road/ }))
    expect(screen.getByText('opened a')).toBeInTheDocument()
  })

  it('shows a translated load error and retries', async () => {
    const user = open([novel], (fake) => {
      fake.projects.list.mockRejectedValueOnce(new WriterError('internal', 'SQLITE secret'))
    })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(en.library.loadFailed)
    expect(alert).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(screen.queryByText(en.library.emptyTitle)).not.toBeInTheDocument()
    await user.click(button(en.common.retry))
    expect(await screen.findByText('The Long Road')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('reads in Arabic', async () => {
    applyLanguage('ar')
    open()
    expect(await screen.findByRole('button', { name: ar.library.createFirst })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: ar.library.title })).toBeInTheDocument()
  })
})

describe('new project', () => {
  it('offers exactly the two blueprints', async () => {
    const user = open()
    const dialog = await openNewProject(user)
    const options = within(dialog).getAllByRole('radio')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveAccessibleName(new RegExp(en.blueprint.novel.label))
    expect(options[1]).toHaveAccessibleName(new RegExp(en.blueprint.blank.label))
    expect(options[0]).toBeChecked()
  })

  it('refuses a blank title', async () => {
    const user = open()
    const dialog = await openNewProject(user)
    await user.type(titleField(), '   ')
    await user.click(button(en.common.create))
    expect(within(dialog).getByRole('alert')).toHaveTextContent(en.titleProblem.required)
    expect(titleField()).toHaveAttribute('aria-invalid', 'true')
    expect(dialog).toBeInTheDocument()
    expect(api.projects.create).not.toHaveBeenCalled()
  })

  it('refuses a title that is too long', async () => {
    const user = open()
    const dialog = await openNewProject(user)
    fireEvent.change(titleField(), { target: { value: 'a'.repeat(201) } })
    await user.click(button(en.common.create))
    expect(within(dialog).getByRole('alert')).toHaveTextContent(en.titleProblem.tooLong)
    expect(api.projects.create).not.toHaveBeenCalled()
  })

  it('creates the project and opens it', async () => {
    const user = open()
    await openNewProject(user)
    await user.type(titleField(), 'رواية')
    await user.click(button(en.common.create))
    expect(api.projects.create).toHaveBeenCalledWith({ title: 'رواية', blueprintId: 'novel' })
    expect(await screen.findByText('opened new-id')).toBeInTheDocument()
  })

  it('creates a blank project from the keyboard', async () => {
    const user = open([novel])
    await user.click(await screen.findByRole('button', { name: en.library.newProject }))
    await user.click(screen.getByRole('radio', { name: new RegExp(en.blueprint.blank.label) }))
    await user.type(titleField(), 'Sketches{Enter}')
    expect(api.projects.create).toHaveBeenCalledWith({ title: 'Sketches', blueprintId: 'blank' })
  })

  it('shows a translated error and stays open when creation fails', async () => {
    const user = open([], (fake) => {
      fake.projects.create.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    })
    const dialog = await openNewProject(user)
    await user.type(titleField(), 'Draft')
    await user.click(button(en.common.create))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(dialog).toBeInTheDocument()
    expect(button(en.common.create)).toBeEnabled()
  })

  it('submits only once and cannot be dismissed while creating', async () => {
    const pending = held<Project>()
    const user = open([], (fake) => {
      fake.projects.create.mockReturnValue(pending.promise)
    })
    const dialog = await openNewProject(user)
    await user.type(titleField(), 'Draft')
    const form = titleField().closest('form')!
    act(() => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })
    expect(button(en.common.create)).toBeDisabled()
    expect(button(en.common.cancel)).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(dialog).toBeInTheDocument()
    expect(api.projects.create).toHaveBeenCalledTimes(1)
    await act(async () => pending.release(fakeProject('late', 'Draft')))
    expect(screen.getByText('opened late')).toBeInTheDocument()
  })

  it('closes on Escape and returns focus to the opener', async () => {
    const user = open()
    await openNewProject(user)
    expect(titleField()).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button(en.library.createFirst)).toHaveFocus()
  })

  it('keeps focus inside the dialog', async () => {
    const user = open([novel])
    await user.click(await screen.findByRole('button', { name: en.library.newProject }))
    const dialog = screen.getByRole('dialog')
    const visited = new Set<Element>()
    for (let step = 0; step < 8; step += 1) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
      visited.add(document.activeElement!)
    }
    expect(visited.size).toBe(4)
    for (let step = 0; step < 8; step += 1) {
      await user.tab({ shift: true })
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    act(() => (document.activeElement as HTMLElement).blur())
    await user.tab()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  })
})

describe('the dashboard', () => {
  const lib = en.library
  const described = (patch: Partial<Novel>) => (fake: ReturnType<typeof fakeApi>) =>
    fake.library.describe('a', patch)

  it('greets the writer by the time of day, by name when there is one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 20, 19, 0))
    open([novel], (fake) => fake.library.greet({ name: 'Sara', dailyGoal: 0 }))
    expect(await screen.findByText(fill(lib.eveningName, { name: 'Sara' }))).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: lib.title })).toBeInTheDocument()
    expect(screen.getByText('Friday, November 20')).toBeVisible()
  })

  it.each<[number, 'morning' | 'afternoon' | 'evening']>([
    [6, 'morning'],
    [13, 'afternoon'],
    [23, 'evening']
  ])('says the right thing at %i', async (hour, key) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 20, hour, 0))
    open([novel])
    expect(await screen.findByText(lib[key])).toBeVisible()
  })

  it('shows words today and the streak', async () => {
    open([novel], (fake) => Object.assign(fake.library.state, { wordsToday: 1620, streak: 5, best: 12 }))
    expect(await screen.findByText(fill(lib.wordsToday, { number: '1,620' }))).toBeVisible()
    expect(screen.getByText(fill(lib.streak, { streak: 5, best: 12 }))).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('measures words today against a daily goal', async () => {
    open([novel], (fake) => {
      fake.library.greet({ name: '', dailyGoal: 1000 })
      fake.library.state.wordsToday = 620
    })
    expect(await screen.findByText(fill(lib.ofGoal, { number: '620', goal: '1,000' }))).toBeVisible()
    const bar = screen.getByRole('progressbar', { name: lib.goal })
    expect(bar).toHaveAttribute('value', '620')
    expect(bar).toHaveAttribute('max', '1000')
  })

  it('shows a novel with its cover, genre, period and progress', async () => {
    open(
      [novel],
      described({
        genre: 'Literary fiction',
        period: '1880s',
        words: 34200,
        chapters: 4,
        targetWords: 80000,
        cover: 'data:image/png;base64,AA=='
      })
    )
    const card = await screen.findByRole('listitem')
    expect(card).toHaveTextContent('Literary fiction, 1880s')
    expect(card).toHaveTextContent(fill(lib.wordsOfTarget, { number: '34,200', target: '80,000' }))
    expect(card.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AA==')
    expect(
      within(card).getByRole('progressbar', { name: fill(lib.progress, { title: 'The Long Road' }) })
    ).toHaveAttribute('value', '34200')
  })

  it.each<[string, Partial<Novel>, string]>([
    ['nothing yet', {}, lib.notStarted],
    ['an edit today', { chapters: 1, updatedAt: '2026-11-20T08:00:00.000Z' }, lib.editedToday],
    ['an edit yesterday', { chapters: 1, updatedAt: '2026-11-19T12:00:00.000Z' }, lib.editedYesterday],
    ['an older edit', { chapters: 1, updatedAt: '2026-11-02T12:00:00.000Z' }, 'Edited Nov 2, 2026'],
    [
      'a pace to the deadline',
      { chapters: 1, words: 400, targetWords: 1000, deadline: '2026-11-22' },
      'Draft due November 22: 200 words a day'
    ],
    [
      'a deadline in another year',
      { chapters: 1, words: 999, targetWords: 1000, deadline: '2027-03-15' },
      'Draft due March 15, 2027: 1 words a day'
    ],
    [
      'a missed deadline',
      { chapters: 1, words: 400, targetWords: 1000, deadline: '2026-11-01' },
      'Draft was due November 1'
    ],
    ['a reached target', { chapters: 1, words: 1000, targetWords: 1000 }, lib.reached]
  ])('notes %s', async (_name, patch, note) => {
    open([novel], described(patch))
    expect(await screen.findByRole('listitem')).toHaveTextContent(note)
  })

  it('continues with the chapter last written', async () => {
    const user = open([novel], described({ chapters: 4, continueAt: { id: 'c4', title: 'The Letter', number: 4 } }))
    await user.click(
      await screen.findByRole('link', { name: fill(lib.continue, { number: 4, title: 'The Letter' }) })
    )
    expect(currentPath()).toBe('/project/a/manuscript/c4')
  })

  it('starts the first chapter of an empty novel', async () => {
    const user = open([novel])
    await user.click(await screen.findByRole('button', { name: lib.first }))
    await waitFor(() => expect(currentPath()).toMatch(/^\/project\/a\/manuscript\/.+/))
    expect((await api.manuscript.list('a')).map((item) => item.title)).toEqual(['Chapter 1'])
  })

  it('hands the new chapter to a manuscript that was already open', async () => {
    const user = open([novel])
    await useManuscriptStore.getState().load('a')
    await user.click(await screen.findByRole('button', { name: lib.first }))
    await waitFor(() => expect(currentPath()).toMatch(/^\/project\/a\/manuscript\/.+/))
    expect(useManuscriptStore.getState().items).toHaveLength(1)
  })

  it('opens the chapter that exists when its picture of the novel is old', async () => {
    const user = open([novel])
    const first = await screen.findByRole('button', { name: lib.first })
    const made = await api.manuscript.create('a', { typeKey: 'chapter', parentId: null, title: 'Dawn' })
    await user.click(first)
    await waitFor(() => expect(currentPath()).toBe(`/project/a/manuscript/${made.id}`))
    expect(await api.manuscript.list('a')).toHaveLength(1)
  })

  it('reads its numbers in Arabic', async () => {
    applyLanguage('ar')
    open([novel])
    expect(await screen.findByRole('button', { name: ar.library.first })).toBeVisible()
    expect(screen.getByRole('heading', { name: ar.library.novels })).toBeVisible()
  })
})

describe('editing a novel', () => {
  const lib = en.library
  const editButton = (title = 'The Long Road') => button(fill(lib.edit, { title }))
  const box = (name: string) => screen.getByRole('textbox', { name })

  async function startEdit(prepare?: (fake: ReturnType<typeof fakeApi>) => void) {
    const user = open([novel], prepare)
    await screen.findByText('The Long Road')
    await user.click(editButton())
    return user
  }

  it('edits every detail in place', async () => {
    const user = await startEdit()
    expect(box(lib.titleLabel)).toHaveFocus()
    await user.clear(box(lib.titleLabel))
    await user.type(box(lib.titleLabel), '  Home ')
    await user.type(box(lib.genre), 'Fantasy')
    await user.type(box(lib.period), 'Spring')
    await user.type(box(lib.target), '90000')
    await user.selectOptions(screen.getByLabelText(lib.pageSize), 'letter')
    fireEvent.change(screen.getByLabelText(lib.deadline), { target: { value: '2027-03-01' } })
    await user.type(box(lib.summary), 'A road.')
    await user.click(button(en.common.save))
    expect(api.library.update).toHaveBeenCalledWith('a', {
      title: 'Home',
      genre: 'Fantasy',
      period: 'Spring',
      targetWords: 90000,
      deadline: '2027-03-01',
      summary: 'A road.',
      pageSize: 'letter'
    })
    expect(await screen.findByText('Home')).toBeVisible()
    expect(screen.queryByRole('textbox', { name: lib.titleLabel })).not.toBeInTheDocument()
    expect(editButton('Home')).toHaveFocus()
  })

  it('offers A4 and Letter, with A4 chosen for a novel that never set one', async () => {
    await startEdit()
    const select = screen.getByLabelText(lib.pageSize)
    expect(select).toHaveValue('a4')
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual([
      lib.pageA4,
      lib.pageLetter
    ])
  })

  it('cancels on Escape without saving', async () => {
    const user = await startEdit()
    await user.type(box(lib.genre), 'x{Escape}')
    expect(screen.queryByRole('textbox', { name: lib.titleLabel })).not.toBeInTheDocument()
    expect(editButton()).toHaveFocus()
    expect(api.library.update).not.toHaveBeenCalled()
  })

  it('refuses a blank title and a target that is not a number', async () => {
    const user = await startEdit()
    await user.clear(box(lib.titleLabel))
    await user.click(button(en.common.save))
    expect(screen.getByRole('alert')).toHaveTextContent(en.titleProblem.required)
    await user.type(box(lib.titleLabel), 'Home')
    await user.type(box(lib.target), '12.5')
    await user.click(button(en.common.save))
    expect(screen.getByRole('alert')).toHaveTextContent(lib.targetProblem)
    expect(api.library.update).not.toHaveBeenCalled()
  })

  it('accepts a target typed in Arabic digits', async () => {
    const user = await startEdit()
    await user.type(box(lib.target), '١٢٠٠')
    await user.click(button(en.common.save))
    expect(api.library.update).toHaveBeenCalledWith('a', expect.objectContaining({ targetWords: 1200 }))
  })

  it('stays open with a translated error when saving fails', async () => {
    const user = await startEdit((fake) => {
      fake.library.update.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    })
    await user.click(button(en.common.save))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(box(lib.titleLabel)).toHaveValue('The Long Road')
  })

  const picture = () => new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' })
  const covered = (fake: ReturnType<typeof fakeApi>) =>
    fake.library.describe('a', { cover: 'data:image/png;base64,AA==' })

  it('keeps a chosen cover only when saved', async () => {
    const user = await startEdit()
    await user.upload(screen.getByLabelText(lib.chooseCover), picture())
    expect(api.library.setCover).not.toHaveBeenCalled()
    await user.click(button(en.common.save))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: lib.titleLabel })).not.toBeInTheDocument())
    expect(api.library.setCover).toHaveBeenCalledWith('a', new Uint8Array([1, 2, 3]))
  })

  it('removes a cover only when saved', async () => {
    const user = await startEdit(covered)
    await user.click(button(lib.removeCover))
    expect(screen.getByLabelText(lib.chooseCover)).toHaveFocus()
    expect(screen.getByText(lib.coverRemoved)).toBeVisible()
    expect(api.library.setCover).not.toHaveBeenCalled()
    await user.click(button(en.common.save))
    await waitFor(() => expect(api.library.setCover).toHaveBeenCalledWith('a', null))
  })

  it.each(['remove', 'choose'])('leaves the cover alone when cancelled after %s', async (step) => {
    const user = await startEdit(covered)
    if (step === 'remove') await user.click(button(lib.removeCover))
    else await user.upload(screen.getByLabelText(lib.chooseCover), picture())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: lib.titleLabel })).not.toBeInTheDocument()
    expect(api.library.setCover).not.toHaveBeenCalled()
  })

  it('forgets a picture chosen by mistake', async () => {
    const user = await startEdit()
    await user.upload(screen.getByLabelText(lib.chooseCover), picture())
    await user.click(button(lib.removeCover))
    await user.click(button(en.common.save))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: lib.titleLabel })).not.toBeInTheDocument())
    expect(api.library.setCover).not.toHaveBeenCalled()
  })

  it('explains a picture that cannot be used and saves nothing else', async () => {
    const user = await startEdit((fake) => {
      fake.library.setCover.mockRejectedValue(new WriterError('validation', 'bad bytes'))
    })
    await user.upload(screen.getByLabelText(lib.chooseCover), picture())
    await user.click(button(en.common.save))
    expect(await screen.findByRole('alert')).toHaveTextContent(lib.coverProblem)
    expect(api.library.update).not.toHaveBeenCalled()
    expect(box(lib.titleLabel)).toBeInTheDocument()
  })
})

describe('deleting', () => {
  async function askToDelete(
    projects: Project[],
    prepare?: (fake: ReturnType<typeof fakeApi>) => void
  ) {
    const user = open(projects, prepare)
    await screen.findByText('The Long Road')
    await user.click(button(withTitle(en.library.delete, 'The Long Road')))
    return { user, dialog: screen.getByRole('dialog', { name: en.deleteProject.heading }) }
  }

  it('asks for confirmation naming the project and cancels safely', async () => {
    const { user, dialog } = await askToDelete([novel, blank])
    expect(dialog).toHaveTextContent('The Long Road')
    expect(button(en.common.cancel)).toHaveFocus()
    await user.click(button(en.common.cancel))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.projects.delete).not.toHaveBeenCalled()
    expect(button(withTitle(en.library.delete, 'The Long Road'))).toHaveFocus()
  })

  it('deletes after confirmation', async () => {
    const { user } = await askToDelete([novel, blank])
    await user.click(button(en.deleteProject.confirm))
    expect(api.projects.delete).toHaveBeenCalledWith('a')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('The Long Road')).not.toBeInTheDocument()
    expect(screen.getByText('دفتر')).toBeInTheDocument()
    expect(button(en.library.newProject)).toHaveFocus()
  })

  it('returns to the empty state after the last project', async () => {
    const { user } = await askToDelete([novel])
    await user.click(button(en.deleteProject.confirm))
    expect(screen.getByText(en.library.emptyTitle)).toBeInTheDocument()
    expect(button(en.library.createFirst)).toHaveFocus()
  })

  it('deletes only once', async () => {
    const pending = held<void>()
    await askToDelete([novel], (fake) => {
      fake.projects.delete.mockReturnValue(pending.promise)
    })
    const confirm = button(en.deleteProject.confirm)
    act(() => {
      fireEvent.click(confirm)
      fireEvent.click(confirm)
    })
    expect(confirm).toBeDisabled()
    expect(api.projects.delete).toHaveBeenCalledTimes(1)
    await act(async () => pending.release())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a translated error and keeps the card when deletion fails', async () => {
    const { user, dialog } = await askToDelete([novel], (fake) => {
      fake.projects.delete.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    })
    await user.click(button(en.deleteProject.confirm))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE')
    expect(screen.getByText('The Long Road', { selector: '.card-title' })).toBeInTheDocument()
  })
})
