import { WriterError } from '@shared/ipc'
import type { WorkspaceLayout } from '@shared/types'
import { createLayout, renameModule, setHidden } from '@shared/workspace'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { useWorkspaceStore } from '../state/workspaceStore'
import { useToasts } from '../state/toasts'
import { fakeApi, fakeProject } from '../testApi'
import {
  currentPath,
  held,
  named,
  openMenu,
  openWorkspace,
  sidebar,
  sidebarLinks
} from '../workspace/testWorkspace'

const one = fakeProject('p1', 'One')
const two = fakeProject('p2', 'Two')
const { manuscript, bible, plot, ideas, notebook } = en.module
const builtInName = en.template['builtin-minimal-writing'].name

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  useWorkspaceStore.getState().reset()
  api = fakeApi([one, two])
})

afterEach(() => {
  useToasts.getState().clear()
  applyLanguage('en')
})

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string) => screen.getByRole('button', { name })

async function arrange(change: (layout: WorkspaceLayout) => WorkspaceLayout) {
  await api.workspace.save('p1', change(await api.workspace.get('p1')))
}

async function openTemplates() {
  const user = openWorkspace(api)
  await openMenu(user)
  await user.click(await screen.findByRole('button', { name: en.workspace.templates }))
  await screen.findByRole('button', { name: named(en.templates.apply, builtInName) })
  return user
}

describe('WorkspaceScreen', () => {
  it('redirects a project route to the first visible module', async () => {
    await arrange((layout) => setHidden(layout, 'manuscript', true))
    openWorkspace(api)
    expect(await heading(bible.title)).toBeInTheDocument()
    expect(currentPath()).toBe('/project/p1/bible')
    expect(await screen.findByRole('tab', { name: en.bible.tab.character })).toBeInTheDocument()
  })

  it('renders the module named by the route with its label', async () => {
    await arrange((layout) => renameModule(layout, 'bible', 'Scraps'))
    openWorkspace(api, '/project/p1/bible')
    expect(await heading('Scraps')).toBeInTheDocument()
    expect(currentPath()).toBe('/project/p1/bible')
  })

  it.each([
    ['a hidden module', '/project/p1/plot'],
    ['a module that is not in the layout', '/project/p1/goals'],
    ['an unknown module', '/project/p1/nonsense']
  ])('redirects a route naming %s', async (_case, path) => {
    await arrange((layout) => setHidden(layout, 'plot', true))
    openWorkspace(api, path)
    expect(await heading(manuscript.title)).toBeInTheDocument()
    expect(currentPath()).toBe('/project/p1/manuscript')
  })

  it('redirects when the module being viewed is hidden and keeps the panel open', async () => {
    const user = openWorkspace(api, '/project/p1/bible')
    await openMenu(user)
    await user.click(await screen.findByRole('button', { name: en.workspace.customize }))
    await user.click(button(named(en.customize.hide, bible.title)))
    await waitFor(() => expect(currentPath()).toBe('/project/p1/manuscript'))
    expect(screen.getByRole('region', { name: en.customize.heading })).toBeInTheDocument()
  })

  it('shows an empty state with customization when no module is visible', async () => {
    await arrange(() => createLayout([]))
    const user = openWorkspace(api, '/project/p1/bible')
    expect(await heading(en.workspace.emptyTitle)).toBeInTheDocument()
    expect(currentPath()).toBe('/project/p1/bible')
    await openMenu(user)
    await user.click(button(en.workspace.customize))
    await user.click(button(named(en.customize.add, plot.title)))
    expect(await heading(plot.title)).toBeInTheDocument()
    expect(currentPath()).toBe('/project/p1/plot')
  })

  it('loads the layout once, however many sections are visited', async () => {
    const user = openWorkspace(api)
    await heading(manuscript.title)
    await openMenu(user)
    await user.click(screen.getByRole('link', { name: bible.title }))
    await heading(bible.title)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.workspace.get).toHaveBeenCalledTimes(1)
  })

  it('redirects an unknown project to the library', async () => {
    openWorkspace(api, '/project/missing/bible')
    expect(await screen.findByText('library page')).toBeInTheDocument()
    expect(currentPath()).toBe('/')
  })

  it('links back to the library', async () => {
    const user = openWorkspace(api)
    await heading(manuscript.title)
    await user.click(screen.getByRole('link', { name: en.library.title }))
    expect(screen.getByText('library page')).toBeInTheDocument()
  })

  it('shows a translated load failure and can retry', async () => {
    api.workspace.get.mockRejectedValueOnce(new WriterError('internal', 'SQLITE secret'))
    const user = openWorkspace(api)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(en.workspace.loadFailed)
    expect(document.body).not.toHaveTextContent('SQLITE')
    await user.click(button(en.common.retry))
    expect(await heading(manuscript.title)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('never shows the previous project, even when its response arrives late', async () => {
    const slow = held<WorkspaceLayout>()
    api.workspace.get.mockReturnValueOnce(slow.promise)
    const user = openWorkspace(api)
    await user.click(screen.getByRole('link', { name: 'switch to p2' }))
    expect(await heading(manuscript.title)).toBeInTheDocument()
    await act(async () => slow.release(createLayout(['bible'])))
    await openMenu(user)
    expect(sidebarLinks()).toEqual([
      manuscript.title,
      bible.title,
      plot.title,
      ideas.title,
      notebook.title
    ])
    expect(currentPath()).toBe('/project/p2/manuscript')
  })

  it('stays on the new project when the previous one turns out to be missing', async () => {
    const slow = held<WorkspaceLayout>()
    api.workspace.get.mockReturnValueOnce(slow.promise)
    const user = openWorkspace(api)
    await user.click(screen.getByRole('link', { name: 'switch to p2' }))
    await heading(manuscript.title)
    await act(async () => slow.fail(new WriterError('not_found', 'gone')))
    expect(currentPath()).toBe('/project/p2/manuscript')
  })

  it('hides the previous sidebar while the next project is loading', async () => {
    const user = openWorkspace(api)
    await heading(manuscript.title)
    const slow = held<WorkspaceLayout>()
    api.workspace.get.mockReturnValueOnce(slow.promise)
    await user.click(screen.getByRole('link', { name: 'switch to p2' }))
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(en.common.loading)
    expect(currentPath()).toBe('/project/p2')
    await act(async () => slow.release(createLayout(['bible'])))
    await openMenu(user)
    expect(sidebarLinks()).toEqual([en.module.bible.title])
  })
})

describe('templates', () => {
  it('lists built-ins translated and offers deletion for user templates only', async () => {
    await api.workspace.saveTemplate('p1', 'template.builtin-blank.name')
    applyLanguage('ar')
    const user = openWorkspace(api)
    await openMenu(user, ar.frame)
    await user.click(await screen.findByRole('button', { name: ar.workspace.templates }))
    const arabicName = ar.template['builtin-minimal-writing'].name
    expect(
      await screen.findByRole('button', { name: named(ar.templates.apply, arabicName) })
    ).toBeInTheDocument()
    expect(screen.getByText('template.builtin-blank.name')).toBeInTheDocument()
    expect(
      button(named(ar.templates.delete, 'template.builtin-blank.name'))
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: named(ar.templates.delete, arabicName) })
    ).not.toBeInTheDocument()
  })

  it('asks before applying a template and then replaces the sidebar', async () => {
    const user = await openTemplates()
    await user.click(button(named(en.templates.apply, builtInName)))
    const dialog = screen.getByRole('dialog', { name: en.templates.applyHeading })
    expect(api.workspace.applyTemplate).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: en.common.cancel }))
    expect(api.workspace.applyTemplate).not.toHaveBeenCalled()
    expect(sidebarLinks()).toHaveLength(5)
    await user.click(button(named(en.templates.apply, builtInName)))
    await user.click(button(en.templates.applyConfirm))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: en.templates.applyHeading })).not.toBeInTheDocument()
    )
    expect(api.workspace.applyTemplate).toHaveBeenCalledWith('p1', 'builtin-minimal-writing')
    expect(sidebarLinks()).toEqual([manuscript.title])
  })

  it('keeps the dialog open with one translated error when applying fails', async () => {
    api.workspace.applyTemplate.mockRejectedValueOnce(new WriterError('not_found', 'raw'))
    const user = await openTemplates()
    await user.click(button(named(en.templates.apply, builtInName)))
    await user.click(button(en.templates.applyConfirm))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.not_found)
    expect(screen.getByRole('dialog', { name: en.templates.applyHeading })).toBeInTheDocument()
    expect(sidebarLinks()).toHaveLength(5)
  })

  it('reproduces order, names and hidden state after saving and applying a template', async () => {
    const user = await openTemplates()
    await user.click(button(en.workspace.customize))
    await user.click(button(named(en.customize.moveDown, manuscript.title)))
    await user.click(button(named(en.customize.hide, plot.title)))
    await user.type(
      screen.getByRole('textbox', { name: named(en.customize.nameFor, ideas.title) }),
      'Home{Enter}'
    )
    const arranged = [bible.title, manuscript.title, 'Home', en.module.notebook.title]
    await waitFor(() => expect(sidebarLinks()).toEqual(arranged))

    await user.click(button(en.workspace.templates))
    await user.type(
      await screen.findByRole('textbox', { name: en.templates.nameLabel }),
      '  Mine {Enter}'
    )
    await screen.findByRole('button', { name: named(en.templates.apply, 'Mine') })
    expect(api.workspace.saveTemplate).toHaveBeenCalledWith('p1', 'Mine')
    expect(screen.getByRole('textbox', { name: en.templates.nameLabel })).toHaveValue('')
    expect(useToasts.getState().toasts.map((toast) => toast.message)).toEqual([en.templates.saved])

    await user.click(button(named(en.templates.apply, builtInName)))
    await user.click(button(en.templates.applyConfirm))
    await waitFor(() => expect(sidebarLinks()).toEqual([manuscript.title]))
    await user.click(button(named(en.templates.apply, 'Mine')))
    await user.click(button(en.templates.applyConfirm))
    await waitFor(() => expect(sidebarLinks()).toEqual(arranged))
    const restored = await api.workspace.get('p1')
    expect(restored.modules.find((module) => module.moduleId === 'plot')?.hidden).toBe(true)
  })

  it('requires a template name', async () => {
    const user = await openTemplates()
    await user.click(button(en.templates.save))
    expect(screen.getByRole('alert')).toHaveTextContent(en.templates.nameRequired)
    expect(api.workspace.saveTemplate).not.toHaveBeenCalled()
  })

  it('asks before deleting a user template', async () => {
    await api.workspace.saveTemplate('p1', 'Mine')
    const user = await openTemplates()
    await user.click(button(named(en.templates.delete, 'Mine')))
    const dialog = screen.getByRole('dialog', { name: en.templates.deleteHeading })
    expect(api.workspace.deleteTemplate).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: en.templates.deleteConfirm }))
    await waitFor(() => expect(screen.queryByText('Mine')).not.toBeInTheDocument())
    expect(api.workspace.deleteTemplate).toHaveBeenCalledWith('user-1')
    expect(screen.getByRole('textbox', { name: en.templates.nameLabel })).toHaveFocus()
    expect(sidebar()).toBeInTheDocument()
  })

  it('shows a translated failure when templates cannot be listed and can retry', async () => {
    api.workspace.listTemplates.mockRejectedValueOnce(new WriterError('internal', 'raw'))
    const user = openWorkspace(api)
    await openMenu(user)
    await user.click(await screen.findByRole('button', { name: en.workspace.templates }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.templates.loadFailed)
    await user.click(button(en.common.retry))
    expect(
      await screen.findByRole('button', { name: named(en.templates.apply, builtInName) })
    ).toBeInTheDocument()
  })
})
