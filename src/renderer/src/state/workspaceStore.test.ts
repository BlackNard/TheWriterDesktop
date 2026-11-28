import { WriterError } from '@shared/ipc'
import type { WorkspaceLayout } from '@shared/types'
import { assignGroup, createGroup, createLayout, setHidden } from '@shared/workspace'
import { beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { fakeApi, fakeProject } from '../testApi'
import { held } from '../workspace/testWorkspace'
import { useWorkspaceStore } from './workspaceStore'

const one = fakeProject('p1', 'One', { blueprintId: 'blank' })
const two = fakeProject('p2', 'Two', { blueprintId: 'novel' })

let api: ReturnType<typeof fakeApi>

const store = () => useWorkspaceStore.getState()
const hidden = (layout: WorkspaceLayout | null | undefined) =>
  layout?.modules.filter((module) => module.hidden).map((module) => module.moduleId)
const internal = () => new WriterError('internal', 'secret')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const hide = (id: 'notes' | 'search') => store().apply((layout) => setHidden(layout, id, true))

beforeEach(() => {
  store().reset()
  api = fakeApi([one, two])
  setApi(api)
})

describe('workspace store', () => {
  it('shows a change at once and saves it', async () => {
    await store().load('p1')
    const saving = hide('notes')
    expect(hidden(store().layout)).toEqual(['notes'])
    await saving
    expect(api.workspace.save).toHaveBeenCalledWith('p1', store().layout)
  })

  it('refuses changes before a layout is loaded', async () => {
    await expect(store().apply((layout) => layout)).rejects.toThrow()
    expect(api.workspace.save).not.toHaveBeenCalled()
  })

  it('drops only the failed change and keeps later ones', async () => {
    await store().load('p1')
    const first = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(first.promise)
    const failing = hide('notes')
    const passing = hide('search')
    expect(hidden(store().layout)).toEqual(['notes', 'search'])
    first.fail(internal())
    await expect(failing).rejects.toThrow()
    await passing
    expect(hidden(store().layout)).toEqual(['search'])
    expect(hidden(await api.workspace.get('p1'))).toEqual(['search'])
    expect(store().failure).toBe('error.internal')
  })

  it('rolls back to the last saved layout when a later change fails', async () => {
    await store().load('p1')
    await hide('notes')
    api.workspace.save.mockRejectedValueOnce(internal())
    await expect(hide('search')).rejects.toThrow()
    expect(hidden(store().layout)).toEqual(['notes'])
  })

  it('fails a change that depends on a group which could not be created', async () => {
    await store().load('p1')
    api.workspace.save.mockRejectedValueOnce(internal())
    const create = store().apply((layout) => createGroup(layout, 'Writing', () => 'g1').layout)
    const assign = store().apply((layout) => assignGroup(layout, 'notes', 'g1'))
    await Promise.all([expect(create).rejects.toThrow(), expect(assign).rejects.toThrow()])
    expect(store().layout).toEqual(createLayout(['manuscript', 'notes', 'search', 'dashboard']))
  })

  it('does not show another project while the new one loads', async () => {
    await store().load('p1')
    const loading = store().load('p2')
    expect(store().projectId).toBe('p2')
    expect(store().layout).toBeNull()
    await loading
    expect(store().layout?.modules).toHaveLength(15)
  })

  it('ignores a slow load of the previous project', async () => {
    const slow = held<WorkspaceLayout>()
    api.workspace.get.mockReturnValueOnce(slow.promise)
    const first = store().load('p1')
    await store().load('p2')
    slow.release(createLayout(['manuscript']))
    await first
    expect(store().projectId).toBe('p2')
    expect(store().layout?.modules).toHaveLength(15)
  })

  it('saves pending changes to their own project after a switch and keeps them off screen', async () => {
    await store().load('p1')
    const slow = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(slow.promise)
    const first = hide('notes')
    const second = hide('search')
    await settle()
    await store().load('p2')
    slow.release(api.workspace.save.mock.calls[0][1])
    await Promise.all([first, second])
    expect(store().projectId).toBe('p2')
    expect(store().layout?.modules).toHaveLength(15)
    expect(api.workspace.save.mock.calls.map(([id]) => id)).toEqual(['p1', 'p1'])
    expect(hidden(api.workspace.save.mock.calls[1][1])).toEqual(['notes', 'search'])
  })

  it('does not report a late failure of the previous project', async () => {
    await store().load('p1')
    const slow = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(slow.promise)
    const failing = hide('notes')
    await store().load('p2')
    slow.fail(internal())
    await expect(failing).rejects.toThrow()
    expect(store().failure).toBeNull()
    expect(store().layout?.modules).toHaveLength(15)
  })

  it('waits for pending saves before reloading a project', async () => {
    await store().load('p1')
    const slow = held<WorkspaceLayout>()
    api.workspace.save.mockReturnValueOnce(slow.promise)
    const saving = hide('notes')
    await store().load('p2')
    const reloading = store().load('p1')
    await settle()
    expect(api.workspace.get).toHaveBeenCalledTimes(2)
    slow.release(api.workspace.save.mock.calls[0][1])
    await Promise.all([saving, reloading])
    expect(api.workspace.get).toHaveBeenCalledTimes(3)
  })

  it('saves a template only after pending changes are saved', async () => {
    await store().load('p1')
    const hiding = hide('notes')
    await store().saveTemplate('Mine')
    await hiding
    const saved = store().templates.find((template) => template.name === 'Mine')
    expect(hidden(saved?.layout)).toEqual(['notes'])
  })

  it('applies and deletes templates', async () => {
    await store().load('p1')
    await store().loadTemplates()
    await store().applyTemplate('builtin-minimal-writing')
    expect(store().layout).toEqual(createLayout(['manuscript', 'notes']))
    await store().saveTemplate('Mine')
    const mine = store().templates.at(-1)!
    await store().deleteTemplate(mine.id)
    expect(store().templates.map((template) => template.id)).not.toContain(mine.id)
  })

  it('enables a module through the api', async () => {
    await store().load('p1')
    await store().enableModule('characters')
    expect(api.workspace.enableModule).toHaveBeenCalledWith('p1', 'characters')
    expect(store().layout?.modules.at(-1)?.moduleId).toBe('characters')
  })
})
