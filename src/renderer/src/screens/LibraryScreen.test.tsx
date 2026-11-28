import { WriterError } from '@shared/ipc'
import type { Project } from '@shared/types'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { applyLanguage, i18n } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { useProjectsStore } from '../state/projectsStore'
import { fakeApi, fakeProject } from '../testApi'
import { LibraryScreen } from './LibraryScreen'

const novel = fakeProject('a', 'The Long Road')
const blank = fakeProject('b', 'دفتر', { blueprintId: 'blank' })

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  useProjectsStore.setState({ projects: [], loaded: false })
})

afterEach(() => {
  applyLanguage('en')
})

function OpenedProject() {
  return <p>opened {useParams().projectId}</p>
}

function open(projects: Project[] = [], prepare?: (fake: ReturnType<typeof fakeApi>) => void) {
  api = fakeApi(projects)
  prepare?.(api)
  setApi(api)
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<LibraryScreen />} />
          <Route path="/project/:projectId" element={<OpenedProject />} />
        </Routes>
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

  it('shows a card with title, type and date for every project', async () => {
    open([novel, blank])
    expect(await screen.findByText('The Long Road')).toBeInTheDocument()
    expect(screen.getByText('دفتر')).toBeInTheDocument()
    const cards = screen.getAllByRole('listitem')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveTextContent(en.blueprint.novel.label)
    expect(cards[0]).toHaveTextContent('Nov 20, 2026')
    expect(cards[1]).toHaveTextContent(en.blueprint.blank.label)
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

describe('renaming', () => {
  const renameButton = () => button(withTitle(en.library.rename, 'The Long Road'))
  const field = () =>
    screen.getByRole('textbox', { name: withTitle(en.library.renameLabel, 'The Long Road') })

  async function startRename(prepare?: (fake: ReturnType<typeof fakeApi>) => void) {
    const user = open([novel], prepare)
    await screen.findByText('The Long Road')
    await user.click(renameButton())
    return user
  }

  it('renames inline', async () => {
    const user = await startRename()
    expect(field()).toHaveFocus()
    expect(field()).toHaveValue('The Long Road')
    await user.clear(field())
    await user.type(field(), '  Home {Enter}')
    expect(api.projects.rename).toHaveBeenCalledWith('a', 'Home')
    expect(await screen.findByText('Home')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(button(withTitle(en.library.rename, 'Home'))).toHaveFocus()
  })

  it('cancels on Escape', async () => {
    const user = await startRename()
    await user.type(field(), ' changed{Escape}')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('The Long Road')).toBeInTheDocument()
    expect(renameButton()).toHaveFocus()
    expect(api.projects.rename).not.toHaveBeenCalled()
  })

  it('does not save an unchanged title', async () => {
    const user = await startRename()
    await user.click(button(en.common.save))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(api.projects.rename).not.toHaveBeenCalled()
  })

  it('refuses a blank title', async () => {
    const user = await startRename()
    await user.clear(field())
    await user.click(button(en.common.save))
    expect(screen.getByRole('alert')).toHaveTextContent(en.titleProblem.required)
    expect(api.projects.rename).not.toHaveBeenCalled()
  })

  it('stays open with a translated error when saving fails', async () => {
    const user = await startRename((fake) => {
      fake.projects.rename.mockRejectedValue(new WriterError('not_found', 'Unknown project: a'))
    })
    await user.type(field(), '!{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.not_found)
    expect(document.body).not.toHaveTextContent('Unknown project')
    expect(field()).toHaveValue('The Long Road!')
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
    expect(useProjectsStore.getState().projects).toHaveLength(1)
  })
})
