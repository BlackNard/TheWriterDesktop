import { WriterError } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { fakeApi, fakeProject } from '../testApi'
import { held } from '../workspace/testWorkspace'
import { flushPendingEdits } from './flush'
import { useManuscriptStore } from './manuscriptStore'

let api: ReturnType<typeof fakeApi>

const store = () => useManuscriptStore.getState()
const titles = () => store().items?.map((item) => item.title)

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One'), fakeProject('p2', 'Two')])
  setApi(api)
})

afterEach(() => store().reset())

describe('manuscript store', () => {
  it('loads, creates, changes, moves and removes', async () => {
    await store().load('p1')
    expect(titles()).toEqual([])
    const first = await store().create({ typeKey: 'chapter', parentId: null, title: 'A' })
    const second = await store().create({ typeKey: 'chapter', parentId: null, title: 'B' })
    await store().update(first, { status: 'final' })
    expect(store().items?.[0].status).toBe('final')
    await store().move(second, { parentId: null, index: 0 })
    expect(titles()).toEqual(['B', 'A'])
    await store().remove(first)
    expect(titles()).toEqual(['B'])
  })

  it('forgets the previous project at once and ignores its late answers', async () => {
    await store().load('p1')
    await store().create({ typeKey: 'chapter', parentId: null, title: 'A' })
    const slow = held<never[]>()
    api.manuscript.list.mockImplementationOnce(() => slow.promise)
    const first = store().load('p1')
    await store().load('p2')
    slow.release([])
    await first
    expect(store().projectId).toBe('p2')
    expect(titles()).toEqual([])
  })

  it('reports a failed change and keeps what was confirmed', async () => {
    await store().load('p1')
    api.manuscript.create.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    await expect(
      store().create({ typeKey: 'chapter', parentId: null, title: 'A' })
    ).rejects.toThrow('disk')
    expect(store().failure).toBe('error.internal')
    expect(titles()).toEqual([])
    await store().create({ typeKey: 'chapter', parentId: null, title: 'B' })
    expect(store().failure).toBeNull()
  })

  it('does not report a change to something already deleted', async () => {
    await store().load('p1')
    await expect(store().update('gone', { status: 'final' })).rejects.toThrow()
    expect(store().failure).toBeNull()
  })

  it('is waited for when the window closes', async () => {
    await store().load('p1')
    const slow = held<never>()
    api.manuscript.create.mockImplementationOnce(() => slow.promise)
    const creating = store().create({ typeKey: 'chapter', parentId: null, title: 'A' })
    let closed = false
    const closing = flushPendingEdits().then(
      () => (closed = true),
      () => (closed = true)
    )
    await Promise.resolve()
    expect(closed).toBe(false)
    slow.fail(new WriterError('internal', 'disk'))
    await expect(creating).rejects.toThrow()
    await closing
  })
})
