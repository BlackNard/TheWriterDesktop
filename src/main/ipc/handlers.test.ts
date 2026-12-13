import { IdeaBoardService } from '../services/ideaBoardService'
import { PlotService } from '../services/plotService'
import { CHANNELS, INTERNAL_ERROR_MESSAGE, type Channel, type IpcResult } from '@shared/ipc'
import type {
  BackupInfo,
  BackupResult,
  LayoutTemplate,
  Project,
  WorkspaceLayout
} from '@shared/types'
import type { IpcMain } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, NON_STRING_IDS } from '../db/testDatabase'
import { SettingsRepo } from '../repos/settingsRepo'
import { NotesService } from '../services/notesService'
import { ProfileImageService } from '../services/profileImageService'
import { BibleService } from '../services/bibleService'
import { ConnectionsService } from '../services/connectionsService'
import { IdeasService } from '../services/ideasService'
import { LibraryService } from '../services/libraryService'
import { ManuscriptService } from '../services/manuscriptService'
import { SnapshotService } from '../services/snapshotService'
import { SprintService } from '../services/sprintService'
import { TaskService } from '../services/taskService'
import { ProjectService } from '../services/projectService'
import { WorkspaceService } from '../services/workspaceService'
import { buildHandlers } from './handlers'
import { registerIpc } from './register'

const backupInfo: BackupInfo = {
  file: 'daily-2026-11-28.db',
  kind: 'daily',
  createdAt: '2026-11-28T00:00:00.000Z',
  sizeBytes: 10
}
const backupResult: BackupResult = { ok: true, file: 'manual.db' }

let dispose: () => void
let projects: ProjectService
let workspace: WorkspaceService
let settings: SettingsRepo
let manuscript: ManuscriptService
let snapshots: SnapshotService
let tasks: TaskService
let plot: PlotService
let board: IdeaBoardService
let sprints: SprintService
let connections: ConnectionsService
let bible: BibleService
let images: ProfileImageService
let notes: NotesService
let library: LibraryService
let ideas: IdeasService
let backups: {
  runNow: ReturnType<typeof vi.fn<() => Promise<BackupResult>>>
  list: ReturnType<typeof vi.fn<() => BackupInfo[]>>
  openFolder: ReturnType<typeof vi.fn<() => Promise<void>>>
}
let handlers: ReturnType<typeof buildHandlers>
let onInternalError: ReturnType<typeof vi.fn<(error: unknown) => void>>

beforeEach(async () => {
  const database = await createTestDatabase()
  dispose = database.dispose
  projects = new ProjectService(database.db)
  workspace = new WorkspaceService(database.db)
  settings = new SettingsRepo(database.db)
  manuscript = new ManuscriptService(database.db)
  snapshots = new SnapshotService(database.db, manuscript)
  tasks = new TaskService(database.db)
  plot = new PlotService(database.db)
  board = new IdeaBoardService(database.db, {
    manuscript: new ManuscriptService(database.db),
    bible: new BibleService(database.db),
    notes: new NotesService(database.db)
  })
  sprints = new SprintService(database.db)
  connections = new ConnectionsService(database.db)
  bible = new BibleService(database.db)
  images = new ProfileImageService(database.db)
  notes = new NotesService(database.db)
  library = new LibraryService(database.db)
  ideas = new IdeasService(database.db)
  backups = {
    runNow: vi.fn(async () => backupResult),
    list: vi.fn(() => [backupInfo]),
    openFolder: vi.fn(async () => {})
  }
  onInternalError = vi.fn()
  handlers = buildHandlers({
    projects,
    library,
    ideas,
    workspace,
    settings,
    manuscript,
    snapshots,
    tasks,
    plot,
    vault: { scan: vi.fn(), apply: vi.fn() },
    music: {
      library: vi.fn(),
      addFiles: vi.fn(),
      addLink: vi.fn(),
      removeTrack: vi.fn(),
      createPlaylist: vi.fn(),
      removePlaylist: vi.fn(),
      setInPlaylist: vi.fn(),
      lookupLink: vi.fn(),
      editTrack: vi.fn(),
      setDuration: vi.fn(),
      renamePlaylist: vi.fn(),
      reorderPlaylist: vi.fn()
    },
    exports: { book: vi.fn(), save: vi.fn(), load: vi.fn() },
    board,
    sprints,
    connections,
    bible,
    images,
    notes,
    backups,
    warnings: () => ['Backup failed'],
    updates: { state: vi.fn(), check: vi.fn(), download: vi.fn(), install: vi.fn() },
    onInternalError
  })
})

afterEach(() => dispose())

async function valueOf<T>(channel: Channel, ...args: unknown[]): Promise<T> {
  const result = await handlers[channel](...args)
  if (!result.ok) throw new Error(`${channel} failed: ${result.error.message}`)
  return result.value as T
}

async function codeOf(channel: Channel, ...args: unknown[]): Promise<string> {
  const result = await handlers[channel](...args)
  return result.ok ? 'ok' : result.error.code
}

async function newProject(): Promise<Project> {
  return valueOf<Project>(CHANNELS.projectsCreate, {
    title: 'Project',
    blueprintId: 'blank'
  })
}

const JUNK: [string, unknown][] = [
  ['missing', undefined],
  ['null', null],
  ['a string', 'novel'],
  ['a number', 7],
  ['a boolean', true],
  ['a list', [{ title: 'T', blueprintId: 'novel' }]]
]

describe('buildHandlers', () => {
  it('has a handler for every channel and no other', () => {
    expect(Object.keys(handlers).sort()).toEqual(Object.values(CHANNELS).sort())
    for (const channel of Object.values(CHANNELS)) expect(handlers[channel]).toBeTypeOf('function')
  })

  it('reports the words of today and the daily goal', async () => {
    library.setWriter({ dailyGoal: 300 })
    await expect(handlers[CHANNELS.writingToday]()).resolves.toEqual({
      ok: true,
      value: { wordsToday: 0, dailyGoal: 300 }
    })
  })

  it('rejects an empty project title as a validation error', async () => {
    await expect(
      handlers[CHANNELS.projectsCreate]({ title: '', blueprintId: 'novel' })
    ).resolves.toEqual({
      ok: false,
      error: {
        code: 'validation',
        message: 'Title must be 1 to 200 characters'
      }
    })
    expect(projects.list()).toEqual([])
  })

  it('creates a project from a valid payload', async () => {
    const result = await handlers[CHANNELS.projectsCreate]({
      title: 'My novel',
      blueprintId: 'novel'
    })
    expect(result).toEqual({ ok: true, value: projects.list()[0] })
    expect(projects.list()[0]).toMatchObject({
      title: 'My novel',
      blueprintId: 'novel'
    })
  })

  it('reports an unknown project as not found', async () => {
    await expect(handlers[CHANNELS.projectsGet]('nope')).resolves.toEqual({
      ok: false,
      error: { code: 'not_found', message: 'Unknown project: nope' }
    })
  })

  it.each(JUNK)('rejects %s as project input without throwing', async (_name, input) => {
    await expect(codeOf(CHANNELS.projectsCreate, input)).resolves.toBe('validation')
    expect(projects.list()).toEqual([])
  })

  it('rejects a call without any argument', async () => {
    await expect(codeOf(CHANNELS.projectsCreate)).resolves.toBe('validation')
  })

  it.each(JUNK)('rejects %s as a settings patch', async (_name, patch) => {
    await expect(codeOf(CHANNELS.settingsSet, patch)).resolves.toBe('validation')
  })

  it.each<Channel>([
    'projects:get',
    'projects:rename',
    'projects:delete',
    'workspace:get',
    'workspace:save',
    'workspace:enableModule',
    'workspace:saveTemplate',
    'workspace:deleteTemplate',
    'workspace:applyTemplate'
  ])('rejects an id that is not text on %s', async (channel) => {
    for (const [, junk] of NON_STRING_IDS) {
      await expect(codeOf(channel, junk('p1'), 'x')).resolves.toBe('validation')
    }
  })

  it('rejects a template id that is not text', async () => {
    const { id } = await newProject()
    await expect(codeOf(CHANNELS.workspaceApplyTemplate, id, null)).resolves.toBe('validation')
  })

  it('rejects an unknown module as a validation error', async () => {
    const { id } = await newProject()
    await expect(codeOf(CHANNELS.workspaceEnableModule, id, 'not-a-module')).resolves.toBe(
      'validation'
    )
  })

  it.each<[string, unknown]>([
    ['an error', new Error('C:\\secret\\path boom')],
    ['a string', 'C:\\secret\\path boom'],
    ['nothing', undefined],
    ['a look-alike of a validation error', { code: 'validation', message: 'secret' }]
  ])('hides the details when a service throws %s', async (_name, thrown) => {
    vi.spyOn(projects, 'list').mockImplementation(() => {
      throw thrown
    })
    const result = await handlers[CHANNELS.projectsList]()
    expect(result).toEqual({
      ok: false,
      error: { code: 'internal', message: expect.any(String) }
    })
    expect(JSON.stringify(result)).not.toMatch(/secret|boom|stack/)
  })

  it('hides the details when an asynchronous dependency rejects', async () => {
    backups.runNow.mockRejectedValueOnce(new Error('C:\\secret\\path boom'))
    const result: IpcResult<unknown> = await handlers[CHANNELS.backupsRunNow]()
    expect(result).toMatchObject({ ok: false, error: { code: 'internal' } })
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('reports an unreadable backup folder as an internal error', async () => {
    backups.list.mockImplementationOnce(() => {
      throw Object.assign(new Error("EACCES: scandir 'C:\\secret'"), {
        code: 'EACCES'
      })
    })
    const result = await handlers[CHANNELS.backupsList]()
    expect(result).toMatchObject({ ok: false, error: { code: 'internal' } })
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('hides the details of a backup that resolves as failed', async () => {
    backups.runNow.mockResolvedValueOnce({
      ok: false,
      error: 'ENOSPC: C:\\secret\\path'
    })
    const result = await handlers[CHANNELS.backupsRunNow]()
    expect(result).toEqual({
      ok: true,
      value: { ok: false, error: INTERNAL_ERROR_MESSAGE }
    })
    expect(JSON.stringify(result)).not.toContain('secret')
    expect(onInternalError.mock.calls).toEqual([['ENOSPC: C:\\secret\\path']])
  })

  it('logs the original of every error it reports as internal', async () => {
    const failure = new Error('boom')
    vi.spyOn(projects, 'list').mockImplementation(() => {
      throw failure
    })
    await handlers[CHANNELS.projectsList]()
    backups.openFolder.mockRejectedValueOnce(failure)
    await handlers[CHANNELS.backupsOpenFolder]()
    expect(onInternalError.mock.calls).toEqual([[failure], [failure]])
  })

  it('does not log expected errors or successful calls', async () => {
    await codeOf(CHANNELS.projectsGet, 'nope')
    await codeOf(CHANNELS.projectsCreate, null)
    await valueOf(CHANNELS.backupsRunNow)
    expect(onInternalError).not.toHaveBeenCalled()
  })

  it('still answers when the logger throws', async () => {
    onInternalError.mockImplementation(() => {
      throw new Error('logger broke')
    })
    backups.openFolder.mockRejectedValueOnce(new Error('boom'))
    await expect(codeOf(CHANNELS.backupsOpenFolder)).resolves.toBe('internal')
    backups.runNow.mockResolvedValueOnce({ ok: false, error: 'boom' })
    await expect(codeOf(CHANNELS.backupsRunNow)).resolves.toBe('ok')
  })

  it('works without a logger', async () => {
    const quiet = buildHandlers({
      projects,
      workspace,
      settings,
      manuscript,
      snapshots,
      tasks,
      plot,
      updates: { state: vi.fn(), check: vi.fn(), download: vi.fn(), install: vi.fn() },
      vault: { scan: vi.fn(), apply: vi.fn() },
      music: {
        library: vi.fn(),
        addFiles: vi.fn(),
        addLink: vi.fn(),
        removeTrack: vi.fn(),
        createPlaylist: vi.fn(),
        removePlaylist: vi.fn(),
        setInPlaylist: vi.fn(),
      lookupLink: vi.fn(),
      editTrack: vi.fn(),
      setDuration: vi.fn(),
      renamePlaylist: vi.fn(),
      reorderPlaylist: vi.fn()
      },
      exports: { book: vi.fn(), save: vi.fn(), load: vi.fn() },
      board,
      sprints,
      connections,
      bible,
      images,
      notes,
      library,
      ideas,
      backups,
      warnings: () => []
    })
    backups.openFolder.mockRejectedValueOnce(new Error('boom'))
    await expect(quiet[CHANNELS.backupsOpenFolder]()).resolves.toMatchObject({
      ok: false
    })
  })

  it('passes project calls through to the service', async () => {
    const created = await newProject()
    await expect(valueOf(CHANNELS.projectsList)).resolves.toEqual([created])
    await expect(valueOf(CHANNELS.projectsRename, created.id, 'Renamed')).resolves.toMatchObject({
      id: created.id,
      title: 'Renamed'
    })
    await expect(valueOf(CHANNELS.projectsGet, created.id)).resolves.toMatchObject({
      title: 'Renamed'
    })
    await expect(valueOf(CHANNELS.projectsDelete, created.id)).resolves.toBeUndefined()
    expect(projects.list()).toEqual([])
  })

  it('passes workspace calls through to the service', async () => {
    const { id } = await newProject()
    const initial = await valueOf<WorkspaceLayout>(CHANNELS.workspaceGet, id)
    expect(initial).toEqual(workspace.get(id))

    const enabled = await valueOf<WorkspaceLayout>(CHANNELS.workspaceEnableModule, id, 'plot')
    expect(enabled.modules.map((entry) => entry.moduleId)).toContain('plot')

    const template = await valueOf<LayoutTemplate>(CHANNELS.workspaceSaveTemplate, id, 'Mine')
    expect(template).toMatchObject({ name: 'Mine', layout: enabled })

    await expect(valueOf(CHANNELS.workspaceSave, id, initial)).resolves.toEqual(initial)
    expect(workspace.get(id)).toEqual(initial)

    await expect(valueOf(CHANNELS.workspaceApplyTemplate, id, template.id)).resolves.toEqual(
      enabled
    )
    expect(workspace.get(id)).toEqual(enabled)

    await expect(valueOf(CHANNELS.workspaceListTemplates)).resolves.toEqual(
      workspace.listTemplates()
    )
    await valueOf(CHANNELS.workspaceDeleteTemplate, template.id)
    expect(workspace.listTemplates().map((entry) => entry.id)).not.toContain(template.id)
  })

  it('passes settings calls through to the repository', async () => {
    await expect(valueOf(CHANNELS.settingsSet, { theme: 'dark' })).resolves.toEqual({
      language: 'en',
      theme: 'dark'
    })
    await expect(valueOf(CHANNELS.settingsGet)).resolves.toEqual(settings.get())
    await expect(codeOf(CHANNELS.settingsSet, { theme: 'neon' })).resolves.toBe('validation')
  })

  it('passes backup and startup calls through', async () => {
    await expect(valueOf(CHANNELS.backupsRunNow)).resolves.toEqual(backupResult)
    await expect(valueOf(CHANNELS.backupsList)).resolves.toEqual([backupInfo])
    await expect(valueOf(CHANNELS.backupsOpenFolder)).resolves.toBeUndefined()
    expect(backups.openFolder).toHaveBeenCalledTimes(1)
    await expect(valueOf(CHANNELS.startupWarnings)).resolves.toEqual(['Backup failed'])
  })
})

describe('manuscript and connection handlers', () => {
  it('writes, reads, moves, links, tags and deletes through the services', async () => {
    const { id: project } = await newProject()
    const add = (title: string) =>
      valueOf<{ id: string }>(CHANNELS.manuscriptCreate, project, {
        typeKey: 'chapter',
        parentId: null,
        title
      })
    const first = (await add('First')).id
    const second = (await add('Second')).id
    const body = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Two words' }] }]
    }

    await expect(valueOf(CHANNELS.manuscriptSaveBody, first, body)).resolves.toMatchObject({
      wordCount: 2
    })
    await expect(valueOf(CHANNELS.manuscriptGet, first)).resolves.toMatchObject({ body })
    await expect(
      valueOf(CHANNELS.manuscriptUpdate, first, { status: 'final' })
    ).resolves.toMatchObject({ status: 'final' })
    await expect(valueOf(CHANNELS.manuscriptMove, second, null, 0)).resolves.toMatchObject([
      { id: second },
      { id: first }
    ])
    await expect(valueOf(CHANNELS.connectionsSetTags, first, ['storm'])).resolves.toEqual(['storm'])
    await expect(valueOf(CHANNELS.connectionsTags, first)).resolves.toEqual(['storm'])
    await expect(valueOf(CHANNELS.connectionsLink, first, second, 'Mentor')).resolves.toHaveLength(
      1
    )
    await expect(valueOf(CHANNELS.connectionsLinks, second)).resolves.toHaveLength(1)
    await expect(valueOf(CHANNELS.connectionsUnlink, first, second, 'Mentor')).resolves.toEqual([])
    await expect(valueOf(CHANNELS.manuscriptDelete, first)).resolves.toMatchObject([{ id: second }])
    await expect(valueOf(CHANNELS.manuscriptList, project)).resolves.toMatchObject([{ id: second }])
  })

  it('passes story bible calls through to the service', async () => {
    const { id: project } = await newProject()
    const made = await valueOf<{ id: string }>(CHANNELS.bibleCreate, project, {
      typeKey: 'character',
      parentId: null,
      title: 'Mara'
    })
    await expect(valueOf(CHANNELS.bibleList, project)).resolves.toMatchObject([{ id: made.id }])
    await expect(valueOf(CHANNELS.bibleRename, made.id, 'Marit')).resolves.toMatchObject({
      title: 'Marit'
    })
    await expect(valueOf(CHANNELS.bibleSearch, project, 'marit')).resolves.toEqual([made.id])
    await expect(valueOf(CHANNELS.bibleAppearances, made.id)).resolves.toEqual([])
    await expect(valueOf(CHANNELS.bibleGraph, project)).resolves.toEqual({
      relations: [],
      mentions: []
    })
    await expect(valueOf(CHANNELS.bibleMove, made.id, null)).resolves.toHaveLength(1)
    await expect(
      valueOf(CHANNELS.bibleUpdate, made.id, { fields: { role: 'Keeper' } })
    ).resolves.toMatchObject({
      fields: { role: 'Keeper' }
    })
    await expect(valueOf(CHANNELS.bibleGet, made.id)).resolves.toMatchObject({
      fields: { role: 'Keeper' }
    })
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0,
      4, 0, 0, 0, 4
    ])
    const added = await valueOf<{ id: string }[]>(CHANNELS.imagesAdd, made.id, png, 'Portrait')
    await expect(valueOf(CHANNELS.imagesList, made.id)).resolves.toHaveLength(1)
    await expect(valueOf(CHANNELS.imagesCaption, added[0].id, 'Later')).resolves.toMatchObject({
      caption: 'Later'
    })
    await expect(valueOf(CHANNELS.imagesRemove, added[0].id)).resolves.toEqual([])
    const written = await valueOf<{ id: string }>(CHANNELS.notesCreate, made.id, {
      typeKey: 'note',
      folderId: null,
      title: 'Voice'
    })
    await expect(valueOf(CHANNELS.notesList, made.id)).resolves.toHaveLength(1)
    await expect(valueOf(CHANNELS.notesRename, written.id, 'Tone')).resolves.toMatchObject({
      title: 'Tone'
    })
    await expect(
      valueOf(CHANNELS.notesSaveBody, written.id, {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Soft #quiet' }]
          }
        ]
      })
    ).resolves.toMatchObject({ wordCount: 2 })
    await expect(valueOf(CHANNELS.notesGet, written.id)).resolves.toMatchObject({ tags: ['quiet'] })
    await expect(valueOf(CHANNELS.notesMove, written.id, null)).resolves.toHaveLength(1)
    await expect(valueOf(CHANNELS.notesLinkables, project)).resolves.toHaveLength(2)
    await expect(valueOf(CHANNELS.notesBacklinks, made.id)).resolves.toEqual([])
    await expect(valueOf(CHANNELS.notesDelete, written.id)).resolves.toEqual([])
    await expect(valueOf(CHANNELS.bibleDelete, made.id)).resolves.toEqual([])
  })

  it.each<[Channel, unknown[]]>([
    [CHANNELS.bibleList, [7]],
    [CHANNELS.bibleCreate, [null, {}]],
    [CHANNELS.bibleRename, [undefined, 'x']],
    [CHANNELS.bibleMove, [{}, null]],
    [CHANNELS.bibleDelete, [true]],
    [CHANNELS.bibleGet, [3]],
    [CHANNELS.bibleUpdate, [null, {}]],
    [CHANNELS.notesList, [1]],
    [CHANNELS.notesCreate, [null, {}]],
    [CHANNELS.notesGet, [{}]],
    [CHANNELS.notesRename, [3, 'x']],
    [CHANNELS.notesMove, [4, null]],
    [CHANNELS.notesDelete, [true]],
    [CHANNELS.notesSaveBody, [null, {}]],
    [CHANNELS.notesLinkables, [5]],
    [CHANNELS.notesBacklinks, [6]],
    [CHANNELS.imagesList, [{}]],
    [CHANNELS.imagesAdd, [7, new Uint8Array(), '']],
    [CHANNELS.imagesCaption, [7, 'x']],
    [CHANNELS.imagesRemove, [null]],
    [CHANNELS.bibleSearch, [null, 'x']],
    [CHANNELS.bibleSearch, ['p', 4]],
    [CHANNELS.bibleAppearances, [null]],
    [CHANNELS.bibleGraph, [5]],
    [CHANNELS.manuscriptList, [7]],
    [CHANNELS.manuscriptGet, [undefined]],
    [CHANNELS.manuscriptCreate, [null, {}]],
    [CHANNELS.manuscriptUpdate, [['x'], {}]],
    [CHANNELS.manuscriptMove, [{}, null, 0]],
    [CHANNELS.manuscriptDelete, [true]],
    [CHANNELS.manuscriptSaveBody, [null, { type: 'doc' }]],
    [CHANNELS.manuscriptFreePage, [7]],
    [CHANNELS.manuscriptMakeChapter, [null, 'T']],
    [CHANNELS.manuscriptGroupScenes, [null, [], 'T']],
    [CHANNELS.manuscriptUngroup, [7]],
    [CHANNELS.connectionsTags, [1]],
    [CHANNELS.connectionsSetTags, [null, []]],
    [CHANNELS.connectionsLinks, [undefined]],
    [CHANNELS.connectionsLink, ['a', 2, '']],
    [CHANNELS.connectionsUnlink, [3, 'b', '']]
  ])('rejects an id that is not text on %s as a validation error', async (channel, args) => {
    await expect(codeOf(channel, ...args)).resolves.toBe('validation')
  })
})

describe('registerIpc', () => {
  const appUrl = 'file:///C:/app/renderer/index.html'
  type Listener = (event: unknown, ...args: unknown[]) => Promise<IpcResult<unknown>>

  function register() {
    const listeners = new Map<string, Listener>()
    const handle = vi.fn((channel: string, listener: Listener) => {
      listeners.set(channel, listener)
    })
    registerIpc({ handle } as unknown as Pick<IpcMain, 'handle'>, handlers, appUrl)
    return { listeners, handle }
  }

  it('registers every channel once', () => {
    const { handle } = register()
    expect(handle.mock.calls.map(([channel]) => channel).sort()).toEqual(
      Object.values(CHANNELS).sort()
    )
  })

  it('runs the handler with the arguments for the app page', async () => {
    const { listeners } = register()
    const create = vi.spyOn(projects, 'create')
    const input = { title: 'From the app', blueprintId: 'blank' }
    const result = await listeners.get(CHANNELS.projectsCreate)!(
      { senderFrame: { url: `${appUrl}#/projects` } },
      input
    )
    expect(result).toMatchObject({
      ok: true,
      value: { title: 'From the app' }
    })
    expect(create).toHaveBeenCalledWith(input)
  })

  it.each<[string, unknown]>([
    ['a foreign page', { senderFrame: { url: 'https://evil.example' } }],
    ['a file outside the app', { senderFrame: { url: 'file:///C:/other/index.html' } }],
    ['an empty url', { senderFrame: { url: '' } }],
    ['a frame without a url', { senderFrame: {} }],
    ['a null frame', { senderFrame: null }],
    ['no frame', {}],
    [
      'a disposed frame',
      {
        senderFrame: {
          get url(): string {
            throw new Error('Render frame was disposed')
          }
        }
      }
    ]
  ])('refuses %s without running the handler', async (_name, event) => {
    const { listeners } = register()
    const create = vi.spyOn(projects, 'create')
    for (const channel of Object.values(CHANNELS)) {
      await expect(
        listeners.get(channel)!(event, {
          title: 'Intruder',
          blueprintId: 'blank'
        })
      ).resolves.toEqual({
        ok: false,
        error: { code: 'internal', message: expect.any(String) }
      })
    }
    expect(create).not.toHaveBeenCalled()
    expect(backups.runNow).not.toHaveBeenCalled()
    expect(backups.openFolder).not.toHaveBeenCalled()
    expect(projects.list()).toEqual([])
  })
})

describe('snapshot handlers', () => {
  const body = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Old' }] }]
  }

  it('takes, reads, restores and removes a snapshot', async () => {
    const project = (await newProject()).id
    const made = await valueOf<{ id: string }>(CHANNELS.manuscriptCreate, project, {
      typeKey: 'chapter',
      parentId: null,
      title: 'One'
    })
    await valueOf(CHANNELS.manuscriptSaveBody, made.id, body)
    const taken = await valueOf<{ id: string }>(CHANNELS.snapshotsCreate, made.id, 'Calm')
    await expect(valueOf(CHANNELS.snapshotsGet, taken.id)).resolves.toMatchObject({ body })
    await expect(valueOf(CHANNELS.snapshotsRestore, taken.id)).resolves.toMatchObject({
      body,
      saved: { gained: 0 },
      backup: { kind: 'restore' }
    })
    await expect(valueOf(CHANNELS.snapshotsRemove, taken.id)).resolves.toBeUndefined()
    await expect(valueOf(CHANNELS.snapshotsList, made.id)).resolves.toMatchObject([
      { kind: 'restore' }
    ])
  })

  it.each<[Channel, unknown[]]>([
    [CHANNELS.snapshotsList, [7]],
    [CHANNELS.snapshotsGet, [undefined]],
    [CHANNELS.snapshotsCreate, [['x'], 'name']],
    [CHANNELS.snapshotsRemove, [{}]],
    [CHANNELS.snapshotsRestore, [null]]
  ])('rejects junk on %s', async (channel, args) => {
    await expect(codeOf(channel, ...args)).resolves.toBe('validation')
  })
})

describe('to-do and search handlers', () => {
  it('adds, changes, lists and removes a to-do', async () => {
    const project = (await newProject()).id
    const added = await valueOf<{ id: string }>(CHANNELS.tasksAdd, project, 'Check the tides')
    await expect(valueOf(CHANNELS.tasksUpdate, added.id, { done: true })).resolves.toMatchObject({
      done: true
    })
    await expect(valueOf(CHANNELS.tasksList, project)).resolves.toMatchObject([{ id: added.id }])
    await expect(valueOf(CHANNELS.tasksRemove, added.id)).resolves.toBeUndefined()
    await expect(valueOf(CHANNELS.tasksList, project)).resolves.toEqual([])
  })

  it('searches the manuscript', async () => {
    const project = (await newProject()).id
    await valueOf(CHANNELS.manuscriptCreate, project, {
      typeKey: 'chapter',
      parentId: null,
      title: 'Harbour'
    })
    await expect(valueOf(CHANNELS.manuscriptSearch, project, 'harb')).resolves.toMatchObject([
      { title: 'Harbour', inTitle: true, count: 0 }
    ])
  })

  it.each<[Channel, unknown[]]>([
    [CHANNELS.manuscriptSearch, [7, 'a']],
    [CHANNELS.manuscriptSearch, ['p1', undefined]],
    [CHANNELS.tasksList, [undefined]],
    [CHANNELS.tasksAdd, [['p1'], 'text']],
    [CHANNELS.tasksUpdate, [{}, { done: true }]],
    [CHANNELS.tasksRemove, [null]]
  ])('rejects junk on %s', async (channel, args) => {
    const project = (await newProject()).id
    await expect(
      codeOf(channel, ...args.map((value) => (value === 'p1' ? project : value)))
    ).resolves.toBe('validation')
  })
})

describe('writing sprint handlers', () => {
  it('starts, reads, finishes and lists a sprint', async () => {
    const project = (await newProject()).id
    await expect(valueOf(CHANNELS.sprintsCurrent)).resolves.toBeNull()
    const started = await valueOf<{ id: string }>(CHANNELS.sprintsStart, project, {
      minutes: 5,
      targetWords: 0
    })
    await expect(valueOf(CHANNELS.sprintsCurrent)).resolves.toEqual(started)
    await expect(valueOf(CHANNELS.sprintsFinish, started.id)).resolves.toMatchObject({
      id: started.id,
      endedAt: expect.any(String)
    })
    await expect(valueOf(CHANNELS.sprintsList, project)).resolves.toMatchObject([
      { id: started.id }
    ])
  })

  it.each<[Channel, unknown[]]>([
    [CHANNELS.sprintsStart, [7, { minutes: 5, targetWords: 0 }]],
    [CHANNELS.sprintsStart, ['p1', 'long']],
    [CHANNELS.sprintsFinish, [undefined]],
    [CHANNELS.sprintsList, [{}]]
  ])('rejects junk on %s', async (channel, args) => {
    const project = (await newProject()).id
    await expect(
      codeOf(channel, ...args.map((value) => (value === 'p1' ? project : value)))
    ).resolves.toBe('validation')
  })
})
