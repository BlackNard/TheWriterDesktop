import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  CHANNELS,
  createApi,
  unwrap,
  WriterError,
  type Bridge,
  type Channel,
  type IpcErrorCode,
  type IpcResult,
  type WriterApi
} from './ipc'

type MethodName = {
  [G in keyof WriterApi]: `${G}:${keyof WriterApi[G] & string}`
}[keyof WriterApi]

type AnyMethod = (...args: unknown[]) => Promise<unknown>

type Groups = Record<string, Record<string, AnyMethod>>

const SAMPLE_ARGS: Record<Channel, unknown[]> = {
  'projects:list': [],
  'projects:get': ['p1'],
  'projects:create': [{ title: 'Title', blueprintId: 'novel' }],
  'projects:rename': ['p1', 'New title'],
  'projects:delete': ['p1'],
  'updates:state': [],
  'updates:check': [],
  'updates:download': [],
  'updates:install': [],
  'library:overview': [],
  'ideas:list': [],
  'ideas:keep': ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'An idea'],
  'library:update': ['p1', { genre: 'Fantasy' }],
  'library:setCover': ['p1', null],
  'library:setWriter': [{ dailyGoal: 500 }],
  'library:writer': [],
  'writing:today': [],
  'workspace:get': ['p1'],
  'workspace:save': ['p1', { version: 1, groups: [], modules: [] }],
  'workspace:enableModule': ['p1', 'plot'],
  'workspace:listTemplates': [],
  'workspace:saveTemplate': ['p1', 'Mine'],
  'workspace:deleteTemplate': ['t1'],
  'workspace:applyTemplate': ['p1', 't1'],
  'settings:get': [],
  'settings:set': [{ theme: 'dark' }],
  'backups:runNow': [],
  'backups:list': [],
  'backups:openFolder': [],
  'startup:warnings': [],
  'manuscript:list': ['p1'],
  'manuscript:get': ['i1'],
  'manuscript:create': ['p1', { typeKey: 'chapter', parentId: null, title: 'One' }],
  'manuscript:update': ['i1', { status: 'final' }],
  'manuscript:move': ['i1', null, 2],
  'manuscript:delete': ['i1'],
  'manuscript:saveBody': ['i1', { type: 'doc' }],
  'manuscript:freePage': ['p1'],
  'manuscript:makeChapter': ['p1', 'Two'],
  'manuscript:groupScenes': ['p1', ['i1'], 'Act'],
  'manuscript:ungroup': ['i1'],
  'manuscript:search': ['p1', 'harbour'],
  'board:get': ['p1'],
  'board:place': ['d1', { x: 1 }],
  'board:link': ['d1', 'd2', true],
  'board:turn': ['d1', 'scene', null],
  'exports:book': ['p1', { format: 'pdf', chapterId: null }],
  'exports:save': ['p1'],
  'exports:load': [],
  'music:library': [],
  'music:addFiles': [],
  'music:addLink': ['https://youtu.be/x'],
  'music:removeTrack': ['t1'],
  'music:createPlaylist': ['Calm'],
  'music:removePlaylist': ['l1'],
  'music:setInPlaylist': ['l1', 't1', true],
  'music:lookupLink': ['https://youtu.be/x'],
  'music:editTrack': ['t1', 'Title', 'Artist'],
  'music:setDuration': ['t1', 90],
  'music:renamePlaylist': ['l1', 'Storms'],
  'music:reorderPlaylist': ['l1', ['t2', 't1']],
  'notes:transfer': ['n1', 'e1'],
  'vault:scan': [],
  'vault:apply': ['p1'],
  'plot:get': ['p1'],
  'plot:add': ['p1', 'beat', ['Setup']],
  'plot:update': ['m1', { title: 'Turn' }],
  'plot:move': ['m1', 1],
  'plot:remove': ['m1'],
  'plot:assign': ['m1', 'i1', true],
  'plot:arrange': ['p1', ['i1']],
  'plot:moment': ['i1', 'Spring'],
  'writing:history': [2026],
  'writing:edited': ['2026-03-05'],
  'tasks:list': ['p1'],
  'tasks:add': ['p1', 'Check the tides'],
  'tasks:update': ['t1', { done: true }],
  'tasks:remove': ['t1'],
  'sprints:start': ['p1', { minutes: 15, targetWords: 0 }],
  'sprints:current': [],
  'sprints:finish': ['s1'],
  'sprints:list': ['p1'],
  'snapshots:list': ['i1'],
  'snapshots:get': ['s1'],
  'snapshots:create': ['i1', 'Calm'],
  'snapshots:remove': ['s1'],
  'snapshots:restore': ['s1'],
  'bible:list': ['p1'],
  'bible:create': ['p1', { typeKey: 'character', parentId: null, title: 'Mara' }],
  'bible:get': ['i1'],
  'bible:appearances': ['i1'],
  'bible:graph': ['p1'],
  'bible:update': ['i1', { fields: { role: 'Keeper' } }],
  'bible:rename': ['i1', 'Marit'],
  'notes:list': ['i1'],
  'notes:create': ['i1', { typeKey: 'note', folderId: null, title: 'Voice' }],
  'notes:get': ['n1'],
  'notes:rename': ['n1', 'Voice'],
  'notes:move': ['n1', null],
  'notes:delete': ['n1'],
  'notes:saveBody': ['n1', { type: 'doc' }],
  'notes:linkables': ['p1'],
  'notes:backlinks': ['i1'],
  'notes:general': ['p1'],
  'notes:createGeneral': ['p1', { typeKey: 'note', folderId: null, title: 'Voice' }],
  'notes:file': ['n1', 'e1'],
  'notes:unfile': ['n1', 'e1'],
  'notes:place': ['n1', null],
  'notes:search': ['p1', 'voice'],
  'notes:graph': ['p1'],
  'images:list': ['i1'],
  'images:add': ['i1', new Uint8Array([1]), 'Portrait'],
  'images:caption': ['m1', 'Portrait'],
  'images:remove': ['m1'],
  'bible:move': ['i1', null],
  'bible:delete': ['i1'],
  'bible:search': ['p1', 'mara'],
  'connections:tags': ['i1'],
  'connections:setTags': ['i1', ['storm']],
  'connections:links': ['i1'],
  'connections:link': ['i1', 'i2', 'Mentor'],
  'connections:unlink': ['i1', 'i2', 'Mentor']
}

function fakeBridge(answer: (channel: Channel) => Promise<IpcResult<never>>) {
  const method = (channel: Channel) => vi.fn((..._args: unknown[]) => answer(channel))
  return {
    projects: {
      list: method('projects:list'),
      get: method('projects:get'),
      create: method('projects:create'),
      rename: method('projects:rename'),
      delete: method('projects:delete')
    },
    ideas: {
      list: method('ideas:list'),
      keep: method('ideas:keep')
    },
    library: {
      overview: method('library:overview'),
      update: method('library:update'),
      setCover: method('library:setCover'),
      setWriter: method('library:setWriter'),
      writer: method('library:writer')
    },
    writing: { today: method('writing:today'), history: method('writing:history'), edited: method('writing:edited') },
    workspace: {
      get: method('workspace:get'),
      save: method('workspace:save'),
      enableModule: method('workspace:enableModule'),
      listTemplates: method('workspace:listTemplates'),
      saveTemplate: method('workspace:saveTemplate'),
      deleteTemplate: method('workspace:deleteTemplate'),
      applyTemplate: method('workspace:applyTemplate')
    },
    settings: { get: method('settings:get'), set: method('settings:set') },
    backups: {
      runNow: method('backups:runNow'),
      list: method('backups:list'),
      openFolder: method('backups:openFolder')
    },
    startup: { warnings: method('startup:warnings') },
    manuscript: {
      list: method('manuscript:list'),
      get: method('manuscript:get'),
      create: method('manuscript:create'),
      update: method('manuscript:update'),
      move: method('manuscript:move'),
      delete: method('manuscript:delete'),
      saveBody: method('manuscript:saveBody'),
      freePage: method('manuscript:freePage'),
      makeChapter: method('manuscript:makeChapter'),
      groupScenes: method('manuscript:groupScenes'),
      ungroup: method('manuscript:ungroup'),
      search: method('manuscript:search')
    },
    sprints: {
      start: method('sprints:start'),
      current: method('sprints:current'),
      finish: method('sprints:finish'),
      list: method('sprints:list')
    },
    board: {
      get: method('board:get'),
      place: method('board:place'),
      link: method('board:link'),
      turn: method('board:turn')
    },
    updates: {
      state: method('updates:state'),
      check: method('updates:check'),
      download: method('updates:download'),
      install: method('updates:install')
    },
    exports: {
      book: method('exports:book'),
      save: method('exports:save'),
      load: method('exports:load')
    },
    music: {
      library: method('music:library'),
      addFiles: method('music:addFiles'),
      addLink: method('music:addLink'),
      removeTrack: method('music:removeTrack'),
      createPlaylist: method('music:createPlaylist'),
      removePlaylist: method('music:removePlaylist'),
      setInPlaylist: method('music:setInPlaylist'),
      lookupLink: method('music:lookupLink'),
      editTrack: method('music:editTrack'),
      setDuration: method('music:setDuration'),
      renamePlaylist: method('music:renamePlaylist'),
      reorderPlaylist: method('music:reorderPlaylist')
    },
    vault: {
      scan: method('vault:scan'),
      apply: method('vault:apply')
    },
    plot: {
      get: method('plot:get'),
      add: method('plot:add'),
      update: method('plot:update'),
      move: method('plot:move'),
      remove: method('plot:remove'),
      assign: method('plot:assign'),
      arrange: method('plot:arrange'),
      moment: method('plot:moment')
    },
    tasks: {
      list: method('tasks:list'),
      add: method('tasks:add'),
      update: method('tasks:update'),
      remove: method('tasks:remove')
    },
    snapshots: {
      list: method('snapshots:list'),
      get: method('snapshots:get'),
      create: method('snapshots:create'),
      remove: method('snapshots:remove'),
      restore: method('snapshots:restore')
    },
    bible: {
      list: method('bible:list'),
      create: method('bible:create'),
      get: method('bible:get'),
      update: method('bible:update'),
      rename: method('bible:rename'),
      move: method('bible:move'),
      delete: method('bible:delete'),
      search: method('bible:search'),
      appearances: method('bible:appearances'),
      graph: method('bible:graph')
    },
    notes: {
      list: method('notes:list'),
      create: method('notes:create'),
      get: method('notes:get'),
      rename: method('notes:rename'),
      move: method('notes:move'),
      transfer: method('notes:transfer'),
      delete: method('notes:delete'),
      saveBody: method('notes:saveBody'),
      linkables: method('notes:linkables'),
      backlinks: method('notes:backlinks'),
      general: method('notes:general'),
      createGeneral: method('notes:createGeneral'),
      file: method('notes:file'),
      unfile: method('notes:unfile'),
      place: method('notes:place'),
      search: method('notes:search'),
      graph: method('notes:graph')
    },
    images: {
      list: method('images:list'),
      add: method('images:add'),
      caption: method('images:caption'),
      remove: method('images:remove')
    },
    connections: {
      tags: method('connections:tags'),
      setTags: method('connections:setTags'),
      links: method('connections:links'),
      link: method('connections:link'),
      unlink: method('connections:unlink')
    }
  } satisfies Bridge<WriterApi>
}

function methodOf(target: object, channel: Channel): AnyMethod {
  const [group, name] = channel.split(':')
  return (target as Groups)[group][name]
}

function channelsOf(target: object): string[] {
  return Object.entries(target as Groups).flatMap(([group, methods]) =>
    Object.keys(methods).map((name) => `${group}:${name}`)
  )
}

const succeed = (channel: Channel) =>
  Promise.resolve({ ok: true, value: `value of ${channel}` } as unknown as IpcResult<never>)

function thrownBy(action: () => unknown): unknown {
  try {
    action()
  } catch (error) {
    return error
  }
  throw new Error('Nothing was thrown')
}

describe('unwrap', () => {
  it('returns the value of a successful result', () => {
    expect(unwrap({ ok: true, value: 5 })).toBe(5)
  })

  it.each<IpcErrorCode>(['validation', 'not_found', 'internal'])(
    'throws a WriterError carrying the %s code and the message',
    (code) => {
      const error = thrownBy(() => unwrap({ ok: false, error: { code, message: 'Nope' } }))
      expect(error).toBeInstanceOf(WriterError)
      expect(error).toMatchObject({ name: 'WriterError', code, message: 'Nope' })
    }
  )
})

describe('CHANNELS', () => {
  it('names one channel per api method', () => {
    expectTypeOf<Channel>().toEqualTypeOf<MethodName>()
    const names = Object.values(CHANNELS)
    expect([...names].sort()).toEqual(Object.keys(SAMPLE_ARGS).sort())
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('createApi', () => {
  it('offers exactly one method per channel', () => {
    const api = createApi(fakeBridge(succeed))
    expect(channelsOf(api).sort()).toEqual(Object.values(CHANNELS).sort())
  })

  it.each(Object.values(CHANNELS))(
    'wires %s to the matching bridge method with its arguments in order',
    async (channel) => {
      const bridge = fakeBridge(succeed)
      const args = SAMPLE_ARGS[channel]
      await expect(methodOf(createApi(bridge), channel)(...args)).resolves.toBe(
        `value of ${channel}`
      )
      expect(vi.mocked(methodOf(bridge, channel)).mock.calls).toEqual([args])
      const calls = Object.values(CHANNELS).flatMap(
        (other) => vi.mocked(methodOf(bridge, other)).mock.calls
      )
      expect(calls).toHaveLength(1)
    }
  )

  it.each(Object.values(CHANNELS))('throws a WriterError when %s fails', async (channel) => {
    const bridge = fakeBridge(() =>
      Promise.resolve({ ok: false, error: { code: 'not_found', message: 'Gone' } })
    )
    const call = methodOf(createApi(bridge), channel)(...SAMPLE_ARGS[channel])
    await expect(call).rejects.toBeInstanceOf(WriterError)
    await expect(call).rejects.toMatchObject({ code: 'not_found', message: 'Gone' })
  })

  it('reports a rejected bridge call as an internal WriterError', async () => {
    const api = createApi(fakeBridge(() => Promise.reject(new Error('C:\\secret\\channel boom'))))
    const call = api.projects.list()
    await expect(call).rejects.toBeInstanceOf(WriterError)
    await expect(call).rejects.toMatchObject({ code: 'internal' })
    await expect(call).rejects.not.toThrow('secret')
  })

  it('reports a bridge method that throws at once as an internal WriterError', async () => {
    const api = createApi(
      fakeBridge(() => {
        throw new Error('An object could not be cloned')
      })
    )
    await expect(api.settings.get()).rejects.toMatchObject({
      name: 'WriterError',
      code: 'internal'
    })
  })
})
