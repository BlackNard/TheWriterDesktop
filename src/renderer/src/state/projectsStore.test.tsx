import { WriterError } from '@shared/ipc'
import { beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { fakeApi, fakeProject } from '../testApi'
import { useProjectsStore } from './projectsStore'

const first = fakeProject('a', 'First')
const second = fakeProject('b', 'Second')

let api: ReturnType<typeof fakeApi>

const store = () => useProjectsStore.getState()
const titles = () => store().projects.map((project) => project.title)

beforeEach(() => {
  api = fakeApi([first, second])
  setApi(api)
  useProjectsStore.setState({ projects: [], loaded: false })
})

describe('projects store', () => {
  it('loads the projects', async () => {
    await store().load()
    expect(titles()).toEqual(['First', 'Second'])
    expect(store().loaded).toBe(true)
  })

  it('stays unloaded and rethrows when loading fails', async () => {
    const failure = new WriterError('internal', 'nope')
    api.projects.list.mockRejectedValue(failure)
    await expect(store().load()).rejects.toBe(failure)
    expect(store().loaded).toBe(false)
  })

  it('creates a project and puts it first', async () => {
    await store().load()
    const created = await store().create('Third', 'blank')
    expect(api.projects.create).toHaveBeenCalledWith({ title: 'Third', blueprintId: 'blank' })
    expect(created.id).toBe('new-id')
    expect(titles()).toEqual(['Third', 'First', 'Second'])
  })

  it('replaces a renamed project in place', async () => {
    await store().load()
    await store().rename('b', 'Renamed')
    expect(api.projects.rename).toHaveBeenCalledWith('b', 'Renamed')
    expect(titles()).toEqual(['First', 'Renamed'])
  })

  it('removes a deleted project', async () => {
    await store().load()
    await store().remove('a')
    expect(api.projects.delete).toHaveBeenCalledWith('a')
    expect(titles()).toEqual(['Second'])
  })

  it('keeps the projects when a change fails', async () => {
    await store().load()
    api.projects.create.mockRejectedValue(new WriterError('internal', 'nope'))
    api.projects.rename.mockRejectedValue(new WriterError('validation', 'nope'))
    api.projects.delete.mockRejectedValue(new WriterError('not_found', 'nope'))
    await expect(store().create('Third', 'blank')).rejects.toThrow('nope')
    await expect(store().rename('a', 'Renamed')).rejects.toThrow('nope')
    await expect(store().remove('a')).rejects.toThrow('nope')
    expect(titles()).toEqual(['First', 'Second'])
  })
})
