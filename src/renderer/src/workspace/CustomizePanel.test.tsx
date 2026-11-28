import { WriterError } from '@shared/ipc'
import type { ModuleId, WorkspaceLayout } from '@shared/types'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../i18n'
import en from '../i18n/en.json'
import { useWorkspaceStore } from '../state/workspaceStore'
import { fakeApi, fakeProject } from '../testApi'
import { held, named, openWorkspace, sidebar, sidebarLinks } from './testWorkspace'

const blank = fakeProject('p1', 'Notebook', { blueprintId: 'blank' })
const { manuscript, notes, search, dashboard, characters } = en.module
const initial = [manuscript.title, notes.title, search.title, dashboard.title]

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  useWorkspaceStore.getState().reset()
  api = fakeApi([blank])
})

afterEach(() => {
  applyLanguage('en')
})

async function openPanel() {
  const user = openWorkspace(api)
  await user.click(await screen.findByRole('button', { name: en.workspace.customize }))
  await screen.findByRole('region', { name: en.customize.heading })
  return user
}

const button = (template: string, name: string) =>
  screen.getByRole('button', { name: named(template, name) })
const field = (template: string, name: string) =>
  screen.getByRole('textbox', { name: named(template, name) })
const groupSelect = (name: string) =>
  screen.getByRole('combobox', { name: named(en.customize.groupFor, name) })
const lastSaved = (): WorkspaceLayout => api.workspace.save.mock.lastCall![1]
const entry = (layout: WorkspaceLayout, id: ModuleId) =>
  layout.modules.find((candidate) => candidate.moduleId === id)

describe('CustomizePanel', () => {
  it('saves a trimmed module name', async () => {
    const user = await openPanel()
    await user.type(field(en.customize.nameFor, notes.title), '  Ideas {Enter}')
    await waitFor(() => expect(api.workspace.save).toHaveBeenCalledTimes(1))
    expect(entry(lastSaved(), 'notes')?.label).toBe('Ideas')
    expect(sidebarLinks()).toContain('Ideas')
    expect(field(en.customize.nameFor, 'Ideas')).toHaveValue('Ideas')
  })

  it('saves a typed name when the field loses focus, and clears it when emptied', async () => {
    const user = await openPanel()
    await user.type(field(en.customize.nameFor, notes.title), 'Ideas')
    await user.tab()
    await waitFor(() => expect(sidebarLinks()).toContain('Ideas'))
    await user.clear(field(en.customize.nameFor, 'Ideas'))
    await user.tab()
    await waitFor(() => expect(sidebarLinks()).toEqual(initial))
    expect(entry(lastSaved(), 'notes')?.label).toBeNull()
    expect(api.workspace.save).toHaveBeenCalledTimes(2)
  })

  it('hides a module and shows it again', async () => {
    const user = await openPanel()
    await user.click(button(en.customize.hide, notes.title))
    await waitFor(() => expect(sidebarLinks()).not.toContain(notes.title))
    expect(entry(lastSaved(), 'notes')?.hidden).toBe(true)
    await user.click(button(en.customize.show, notes.title))
    await waitFor(() => expect(sidebarLinks()).toEqual(initial))
    expect(entry(lastSaved(), 'notes')?.hidden).toBe(false)
  })

  it('moves a module down and up within the whole list, hidden modules included', async () => {
    const user = await openPanel()
    await user.click(button(en.customize.hide, notes.title))
    await user.click(button(en.customize.moveDown, manuscript.title))
    await waitFor(() => expect(api.workspace.save).toHaveBeenCalledTimes(2))
    expect(lastSaved().modules.map((module) => module.moduleId)).toEqual([
      'notes',
      'manuscript',
      'search',
      'dashboard'
    ])
    await user.click(button(en.customize.moveDown, manuscript.title))
    await waitFor(() =>
      expect(sidebarLinks()).toEqual([search.title, manuscript.title, dashboard.title])
    )
    await user.click(button(en.customize.moveUp, manuscript.title))
    await waitFor(() =>
      expect(sidebarLinks()).toEqual([manuscript.title, search.title, dashboard.title])
    )
    expect(button(en.customize.moveUp, notes.title)).toBeDisabled()
    expect(button(en.customize.moveDown, dashboard.title)).toBeDisabled()
  })

  it('removes a module', async () => {
    const user = await openPanel()
    await user.click(button(en.customize.remove, notes.title))
    await waitFor(() => expect(api.workspace.save).toHaveBeenCalledTimes(1))
    expect(entry(lastSaved(), 'notes')).toBeUndefined()
    expect(sidebarLinks()).not.toContain(notes.title)
    expect(button(en.customize.add, notes.title)).toBeInTheDocument()
  })

  it('adds a module through enableModule so its entity types are installed', async () => {
    const user = await openPanel()
    await user.click(button(en.customize.add, characters.title))
    await waitFor(() => expect(sidebarLinks()).toContain(characters.title))
    expect(api.workspace.enableModule).toHaveBeenCalledWith('p1', 'characters')
    expect(api.workspace.save).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('button', { name: named(en.customize.add, characters.title) })
    ).not.toBeInTheDocument()
  })

  it('creates, assigns, renames and deletes a group, trimming names', async () => {
    const user = await openPanel()
    const newGroup = screen.getByRole('textbox', { name: en.customize.newGroup })
    await user.type(newGroup, '   {Enter}')
    expect(api.workspace.save).not.toHaveBeenCalled()
    await user.clear(newGroup)
    await user.type(newGroup, ' Writing ')
    await user.click(screen.getByRole('button', { name: en.customize.createGroup }))
    await waitFor(() => expect(newGroup).toHaveValue(''))
    expect(lastSaved().groups.map((group) => group.label)).toEqual(['Writing'])

    await user.selectOptions(groupSelect(notes.title), 'Writing')
    expect(within(sidebar()).getByRole('list', { name: 'Writing' })).toBeInTheDocument()
    await waitFor(() =>
      expect(entry(lastSaved(), 'notes')?.groupId).toBe(lastSaved().groups[0].id)
    )

    await user.clear(field(en.customize.groupName, 'Writing'))
    await user.type(field(en.customize.groupName, 'Writing'), '  Drafts {Enter}')
    await waitFor(() => expect(lastSaved().groups[0].label).toBe('Drafts'))

    const saves = api.workspace.save.mock.calls.length
    await user.clear(field(en.customize.groupName, 'Drafts'))
    await user.tab()
    expect(field(en.customize.groupName, 'Drafts')).toHaveValue('Drafts')
    expect(api.workspace.save).toHaveBeenCalledTimes(saves)

    await user.selectOptions(groupSelect(notes.title), en.customize.noGroup)
    await waitFor(() => expect(entry(lastSaved(), 'notes')?.groupId).toBeNull())
    await user.selectOptions(groupSelect(notes.title), 'Drafts')
    await user.click(button(en.customize.deleteGroup, 'Drafts'))
    await waitFor(() => expect(lastSaved().groups).toEqual([]))
    expect(entry(lastSaved(), 'notes')?.groupId).toBeNull()
    expect(within(sidebar()).queryByRole('heading')).not.toBeInTheDocument()
  })

  it('restores the previous sidebar and shows a translated error when a save fails', async () => {
    const save = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(save.promise)
    const user = await openPanel()
    await user.click(button(en.customize.hide, notes.title))
    expect(sidebarLinks()).not.toContain(notes.title)
    await act(async () => save.fail(new WriterError('internal', 'SQLITE_FULL secret')))
    expect(sidebarLinks()).toEqual(initial)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(en.workspace.saveFailed)
    expect(alert).toHaveTextContent(en.error.internal)
    expect(document.body).not.toHaveTextContent('SQLITE_FULL')
    await user.click(button(en.customize.hide, notes.title))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('disables a button while its change is being saved and then restores focus', async () => {
    const save = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(save.promise)
    const user = await openPanel()
    const down = button(en.customize.moveDown, manuscript.title)
    await user.click(down)
    expect(down).toBeDisabled()
    expect(button(en.customize.hide, notes.title)).toBeEnabled()
    await user.click(down)
    expect(api.workspace.save).toHaveBeenCalledTimes(1)
    down.blur()
    await act(async () => save.release(api.workspace.save.mock.calls[0][1]))
    expect(down).toBeEnabled()
    expect(down).toHaveFocus()
  })

  it('keeps every edit when changes are made faster than they are saved', async () => {
    const first = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(first.promise)
    const user = await openPanel()
    await user.click(button(en.customize.hide, notes.title))
    await user.click(button(en.customize.hide, search.title))
    await user.type(field(en.customize.nameFor, dashboard.title), 'Home{Enter}')
    expect(sidebarLinks()).toEqual([manuscript.title, 'Home'])
    expect(api.workspace.save).toHaveBeenCalledTimes(1)
    await act(async () => first.release(api.workspace.save.mock.calls[0][1]))
    await waitFor(() => expect(api.workspace.save).toHaveBeenCalledTimes(3))
    expect(entry(lastSaved(), 'notes')?.hidden).toBe(true)
    expect(entry(lastSaved(), 'search')?.hidden).toBe(true)
    expect(entry(lastSaved(), 'dashboard')?.label).toBe('Home')
    expect(sidebarLinks()).toEqual([manuscript.title, 'Home'])
  })
})
