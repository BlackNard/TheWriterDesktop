import type { VaultResult, VaultScan } from './vault'
import type { UpdateState } from './updates'
import type { LinkDetails, MusicLibrary } from './music'
import type { CardPatch, IdeaBoard, TurnKind } from './ideaBoard'
import type { MarkKind, MarkPatch, PlotBoard } from './plot'
import type {
  Appearance,
  AppSettings,
  BibleEntry,
  BibleGraph,
  BibleProfile,
  BibleProfilePatch,
  Backlink,
  NotesGraph,
  LinkTarget,
  NewNote,
  NoteDocument,
  NoteEntry,
  BackupInfo,
  BackupResult,
  BlueprintId,
  ChapterMatches,
  ItemLink,
  LayoutTemplate,
  Idea,
  LibraryOverview,
  ManuscriptDocument,
  ManuscriptItem,
  ManuscriptPatch,
  ModuleId,
  NewManuscriptItem,
  NewBibleEntry,
  Novel,
  NovelPatch,
  Project,
  ProfileImage,
  SavedBody,
  SavedNote,
  DocNode,
  Restored,
  Snapshot,
  SnapshotDocument,
  Sprint,
  SprintPlan,
  Task,
  TaskPatch,
  WorkspaceLayout,
  Writer,
  EditedChapter,
  ExportRequest,
  WritingHistory,
  WritingToday
} from './types'

export type IpcErrorCode = 'validation' | 'not_found' | 'internal'

export type IpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: IpcErrorCode; message: string } }

export const INTERNAL_ERROR_MESSAGE = 'Something went wrong'

export class WriterError extends Error {
  constructor(
    readonly code: IpcErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'WriterError'
  }
}

export function unwrap<T>(result: IpcResult<T>): T {
  if (result.ok) return result.value
  throw new WriterError(result.error.code, result.error.message)
}

export const CHANNELS = {
  projectsList: 'projects:list',
  projectsGet: 'projects:get',
  projectsCreate: 'projects:create',
  projectsRename: 'projects:rename',
  projectsDelete: 'projects:delete',
  libraryOverview: 'library:overview',
  libraryUpdate: 'library:update',
  librarySetCover: 'library:setCover',
  librarySetWriter: 'library:setWriter',
  libraryWriter: 'library:writer',
  writingToday: 'writing:today',
  writingHistory: 'writing:history',
  writingEdited: 'writing:edited',
  ideasList: 'ideas:list',
  ideasKeep: 'ideas:keep',
  workspaceGet: 'workspace:get',
  workspaceSave: 'workspace:save',
  workspaceEnableModule: 'workspace:enableModule',
  workspaceListTemplates: 'workspace:listTemplates',
  workspaceSaveTemplate: 'workspace:saveTemplate',
  workspaceDeleteTemplate: 'workspace:deleteTemplate',
  workspaceApplyTemplate: 'workspace:applyTemplate',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  backupsRunNow: 'backups:runNow',
  backupsList: 'backups:list',
  backupsOpenFolder: 'backups:openFolder',
  startupWarnings: 'startup:warnings',
  updatesState: 'updates:state',
  updatesCheck: 'updates:check',
  updatesDownload: 'updates:download',
  updatesInstall: 'updates:install',
  manuscriptList: 'manuscript:list',
  manuscriptGet: 'manuscript:get',
  manuscriptCreate: 'manuscript:create',
  manuscriptUpdate: 'manuscript:update',
  manuscriptMove: 'manuscript:move',
  manuscriptDelete: 'manuscript:delete',
  manuscriptSaveBody: 'manuscript:saveBody',
  manuscriptFreePage: 'manuscript:freePage',
  manuscriptMakeChapter: 'manuscript:makeChapter',
  manuscriptGroupScenes: 'manuscript:groupScenes',
  manuscriptUngroup: 'manuscript:ungroup',
  manuscriptSearch: 'manuscript:search',
  boardGet: 'board:get',
  boardPlace: 'board:place',
  boardLink: 'board:link',
  boardTurn: 'board:turn',
  exportsBook: 'exports:book',
  exportsSave: 'exports:save',
  exportsLoad: 'exports:load',
  musicLibrary: 'music:library',
  musicAddFiles: 'music:addFiles',
  musicAddLink: 'music:addLink',
  musicRemoveTrack: 'music:removeTrack',
  musicCreatePlaylist: 'music:createPlaylist',
  musicRemovePlaylist: 'music:removePlaylist',
  musicSetInPlaylist: 'music:setInPlaylist',
  musicLookupLink: 'music:lookupLink',
  musicEditTrack: 'music:editTrack',
  musicSetDuration: 'music:setDuration',
  musicRenamePlaylist: 'music:renamePlaylist',
  musicReorderPlaylist: 'music:reorderPlaylist',
  notesTransfer: 'notes:transfer',
  vaultScan: 'vault:scan',
  vaultApply: 'vault:apply',
  plotGet: 'plot:get',
  plotAdd: 'plot:add',
  plotUpdate: 'plot:update',
  plotMove: 'plot:move',
  plotRemove: 'plot:remove',
  plotAssign: 'plot:assign',
  plotArrange: 'plot:arrange',
  plotMoment: 'plot:moment',
  tasksList: 'tasks:list',
  tasksAdd: 'tasks:add',
  tasksUpdate: 'tasks:update',
  tasksRemove: 'tasks:remove',
  sprintsStart: 'sprints:start',
  sprintsCurrent: 'sprints:current',
  sprintsFinish: 'sprints:finish',
  sprintsList: 'sprints:list',
  snapshotsList: 'snapshots:list',
  snapshotsGet: 'snapshots:get',
  snapshotsCreate: 'snapshots:create',
  snapshotsRemove: 'snapshots:remove',
  snapshotsRestore: 'snapshots:restore',
  bibleList: 'bible:list',
  bibleCreate: 'bible:create',
  bibleGet: 'bible:get',
  bibleUpdate: 'bible:update',
  bibleRename: 'bible:rename',
  bibleMove: 'bible:move',
  bibleDelete: 'bible:delete',
  bibleSearch: 'bible:search',
  bibleAppearances: 'bible:appearances',
  bibleGraph: 'bible:graph',
  notesList: 'notes:list',
  notesCreate: 'notes:create',
  notesGet: 'notes:get',
  notesRename: 'notes:rename',
  notesMove: 'notes:move',
  notesDelete: 'notes:delete',
  notesSaveBody: 'notes:saveBody',
  notesLinkables: 'notes:linkables',
  notesBacklinks: 'notes:backlinks',
  notesGeneral: 'notes:general',
  notesCreateGeneral: 'notes:createGeneral',
  notesFile: 'notes:file',
  notesUnfile: 'notes:unfile',
  notesPlace: 'notes:place',
  notesSearch: 'notes:search',
  notesGraph: 'notes:graph',
  imagesList: 'images:list',
  imagesAdd: 'images:add',
  imagesCaption: 'images:caption',
  imagesRemove: 'images:remove',
  connectionsTags: 'connections:tags',
  connectionsSetTags: 'connections:setTags',
  connectionsLinks: 'connections:links',
  connectionsLink: 'connections:link',
  connectionsUnlink: 'connections:unlink'
} as const

export type Channel = (typeof CHANNELS)[keyof typeof CHANNELS]

export const FLUSH_REQUEST = 'flush:request'
export const FLUSH_REPLY = 'flush:reply'

export interface LifecycleBridge {
  onFlushRequest(listener: (id: number) => void): () => void
  reportFlush(id: number, saved: boolean): void
}

export interface WriterApi {
  projects: {
    list(): Promise<Project[]>
    get(id: string): Promise<Project>
    create(input: { title: string; blueprintId: BlueprintId }): Promise<Project>
    rename(id: string, title: string): Promise<Project>
    delete(id: string): Promise<void>
  }
  ideas: {
    list(): Promise<Idea[]>
    keep(id: string, projectId: string | null, text: string): Promise<Idea | null>
  }
  library: {
    overview(): Promise<LibraryOverview>
    update(id: string, patch: NovelPatch): Promise<Novel>
    setCover(id: string, bytes: Uint8Array | null): Promise<Novel>
    setWriter(patch: Partial<Writer>): Promise<Writer>
    writer(): Promise<Writer>
  }
  writing: {
    today(): Promise<WritingToday>
    history(year: number): Promise<WritingHistory>
    edited(day: string): Promise<EditedChapter[]>
  }
  workspace: {
    get(projectId: string): Promise<WorkspaceLayout>
    save(projectId: string, layout: WorkspaceLayout): Promise<WorkspaceLayout>
    enableModule(projectId: string, moduleId: ModuleId): Promise<WorkspaceLayout>
    listTemplates(): Promise<LayoutTemplate[]>
    saveTemplate(projectId: string, name: string): Promise<LayoutTemplate>
    deleteTemplate(id: string): Promise<void>
    applyTemplate(projectId: string, templateId: string): Promise<WorkspaceLayout>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  backups: {
    runNow(): Promise<BackupResult>
    list(): Promise<BackupInfo[]>
    openFolder(): Promise<void>
  }
  startup: {
    warnings(): Promise<string[]>
  }
  updates: {
    state(): Promise<UpdateState>
    check(): Promise<UpdateState>
    download(): Promise<UpdateState>
    install(): Promise<UpdateState>
  }
  manuscript: {
    list(projectId: string): Promise<ManuscriptItem[]>
    get(id: string): Promise<ManuscriptDocument>
    create(
      projectId: string,
      input: NewManuscriptItem
    ): Promise<{ id: string; items: ManuscriptItem[] }>
    update(id: string, patch: ManuscriptPatch): Promise<ManuscriptItem>
    move(id: string, parentId: string | null, index: number): Promise<ManuscriptItem[]>
    delete(id: string): Promise<ManuscriptItem[]>
    saveBody(id: string, body: DocNode): Promise<SavedBody>
    freePage(projectId: string): Promise<ManuscriptDocument>
    makeChapter(projectId: string, title: string): Promise<{ id: string; items: ManuscriptItem[] }>
    groupScenes(
      projectId: string,
      sceneIds: string[],
      title: string
    ): Promise<{ id: string; items: ManuscriptItem[] }>
    ungroup(id: string): Promise<ManuscriptItem[]>
    search(projectId: string, query: string): Promise<ChapterMatches[]>
  }
  board: {
    get(projectId: string): Promise<IdeaBoard>
    place(ideaId: string, patch: CardPatch): Promise<IdeaBoard>
    link(firstId: string, secondId: string, on: boolean): Promise<IdeaBoard>
    turn(ideaId: string, kind: TurnKind, ownerId: string | null): Promise<IdeaBoard>
  }
  exports: {
    book(projectId: string, request: ExportRequest): Promise<{ saved: boolean; pages: number }>
    save(projectId: string): Promise<{ saved: boolean }>
    load(): Promise<{ projectId: string | null }>
  }
  music: {
    library(): Promise<MusicLibrary>
    addFiles(): Promise<MusicLibrary>
    addLink(url: string, title?: string, artist?: string): Promise<MusicLibrary>
    lookupLink(url: string): Promise<LinkDetails | null>
    editTrack(id: string, title: string, artist: string): Promise<MusicLibrary>
    setDuration(id: string, seconds: number): Promise<MusicLibrary>
    renamePlaylist(id: string, name: string): Promise<MusicLibrary>
    reorderPlaylist(id: string, trackIds: string[]): Promise<MusicLibrary>
    removeTrack(id: string): Promise<MusicLibrary>
    createPlaylist(name: string): Promise<MusicLibrary>
    removePlaylist(id: string): Promise<MusicLibrary>
    setInPlaylist(playlistId: string, trackId: string, on: boolean): Promise<MusicLibrary>
  }
  vault: {
    scan(): Promise<VaultScan | null>
    apply(projectId: string): Promise<VaultResult>
  }
  plot: {
    get(projectId: string): Promise<PlotBoard>
    add(projectId: string, kind: MarkKind, titles: string[]): Promise<PlotBoard>
    update(id: string, patch: MarkPatch): Promise<PlotBoard>
    move(id: string, step: 1 | -1): Promise<PlotBoard>
    remove(id: string): Promise<PlotBoard>
    assign(id: string, itemId: string, on: boolean): Promise<PlotBoard>
    arrange(projectId: string, itemIds: string[]): Promise<PlotBoard>
    moment(itemId: string, text: string): Promise<PlotBoard>
  }
  tasks: {
    list(projectId: string): Promise<Task[]>
    add(projectId: string, text: string): Promise<Task>
    update(id: string, patch: TaskPatch): Promise<Task>
    remove(id: string): Promise<void>
  }
  sprints: {
    start(projectId: string, plan: SprintPlan): Promise<Sprint>
    current(): Promise<Sprint | null>
    finish(id: string): Promise<Sprint>
    list(projectId: string): Promise<Sprint[]>
  }
  snapshots: {
    list(itemId: string): Promise<Snapshot[]>
    get(id: string): Promise<SnapshotDocument>
    create(itemId: string, name: string): Promise<Snapshot>
    remove(id: string): Promise<void>
    restore(id: string): Promise<Restored>
  }
  bible: {
    list(projectId: string): Promise<BibleEntry[]>
    create(
      projectId: string,
      input: NewBibleEntry
    ): Promise<{ id: string; entries: BibleEntry[] }>
    get(id: string): Promise<BibleProfile>
    update(id: string, patch: BibleProfilePatch): Promise<BibleProfile>
    rename(id: string, title: string): Promise<BibleEntry>
    move(id: string, parentId: string | null): Promise<BibleEntry[]>
    delete(id: string): Promise<BibleEntry[]>
    search(projectId: string, query: string): Promise<string[]>
    appearances(id: string): Promise<Appearance[]>
    graph(projectId: string): Promise<BibleGraph>
  }
  notes: {
    list(ownerId: string): Promise<NoteEntry[]>
    create(ownerId: string, input: NewNote): Promise<{ id: string; notes: NoteEntry[] }>
    get(id: string): Promise<NoteDocument>
    rename(id: string, title: string): Promise<NoteEntry>
    move(id: string, folderId: string | null): Promise<NoteEntry[]>
    transfer(id: string, ownerId: string): Promise<NoteEntry[]>
    delete(id: string): Promise<NoteEntry[]>
    saveBody(id: string, body: DocNode): Promise<SavedNote>
    linkables(projectId: string): Promise<LinkTarget[]>
    backlinks(itemId: string): Promise<Backlink[]>
    general(projectId: string): Promise<NoteEntry[]>
    createGeneral(projectId: string, input: NewNote): Promise<{ id: string; notes: NoteEntry[] }>
    file(noteId: string, profileId: string): Promise<NoteEntry[]>
    unfile(noteId: string, profileId: string): Promise<NoteEntry[]>
    place(noteId: string, folderId: string | null): Promise<NoteEntry[]>
    search(projectId: string, query: string): Promise<string[]>
    graph(projectId: string): Promise<NotesGraph>
  }
  images: {
    list(itemId: string): Promise<ProfileImage[]>
    add(itemId: string, bytes: Uint8Array, caption: string): Promise<ProfileImage[]>
    caption(id: string, caption: string): Promise<ProfileImage>
    remove(id: string): Promise<ProfileImage[]>
  }
  connections: {
    tags(itemId: string): Promise<string[]>
    setTags(itemId: string, tags: string[]): Promise<string[]>
    links(itemId: string): Promise<ItemLink[]>
    link(sourceId: string, targetId: string, label: string): Promise<ItemLink[]>
    unlink(sourceId: string, targetId: string, label: string): Promise<ItemLink[]>
  }
}

export type Bridge<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => Promise<infer R>
    ? (...args: A) => Promise<IpcResult<R>>
    : Bridge<T[K]>
}

function unwrapping<A extends unknown[], R>(
  method: (...args: A) => Promise<IpcResult<R>>
): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return unwrap(await method(...args))
    } catch (error) {
      if (error instanceof WriterError) throw error
      throw new WriterError('internal', INTERNAL_ERROR_MESSAGE)
    }
  }
}

export function createApi(bridge: Bridge<WriterApi>): WriterApi {
  const { projects, ideas, library, writing, workspace } = bridge
  const { settings, backups, startup, updates, manuscript, snapshots, connections, tasks, sprints, plot, board, exports: files, music, vault } = bridge
  const { bible, images, notes } = bridge
  return {
    projects: {
      list: unwrapping(projects.list),
      get: unwrapping(projects.get),
      create: unwrapping(projects.create),
      rename: unwrapping(projects.rename),
      delete: unwrapping(projects.delete)
    },
    ideas: {
      list: unwrapping(ideas.list),
      keep: unwrapping(ideas.keep)
    },
    library: {
      overview: unwrapping(library.overview),
      update: unwrapping(library.update),
      setCover: unwrapping(library.setCover),
      setWriter: unwrapping(library.setWriter),
      writer: unwrapping(library.writer)
    },
    writing: {
      today: unwrapping(writing.today),
      history: unwrapping(writing.history),
      edited: unwrapping(writing.edited)
    },
    workspace: {
      get: unwrapping(workspace.get),
      save: unwrapping(workspace.save),
      enableModule: unwrapping(workspace.enableModule),
      listTemplates: unwrapping(workspace.listTemplates),
      saveTemplate: unwrapping(workspace.saveTemplate),
      deleteTemplate: unwrapping(workspace.deleteTemplate),
      applyTemplate: unwrapping(workspace.applyTemplate)
    },
    settings: {
      get: unwrapping(settings.get),
      set: unwrapping(settings.set)
    },
    backups: {
      runNow: unwrapping(backups.runNow),
      list: unwrapping(backups.list),
      openFolder: unwrapping(backups.openFolder)
    },
    startup: {
      warnings: unwrapping(startup.warnings)
    },
    updates: {
      state: unwrapping(updates.state),
      check: unwrapping(updates.check),
      download: unwrapping(updates.download),
      install: unwrapping(updates.install)
    },
    manuscript: {
      list: unwrapping(manuscript.list),
      get: unwrapping(manuscript.get),
      create: unwrapping(manuscript.create),
      update: unwrapping(manuscript.update),
      move: unwrapping(manuscript.move),
      delete: unwrapping(manuscript.delete),
      saveBody: unwrapping(manuscript.saveBody),
      freePage: unwrapping(manuscript.freePage),
      makeChapter: unwrapping(manuscript.makeChapter),
      groupScenes: unwrapping(manuscript.groupScenes),
      ungroup: unwrapping(manuscript.ungroup),
      search: unwrapping(manuscript.search)
    },
    board: {
      get: unwrapping(board.get),
      place: unwrapping(board.place),
      link: unwrapping(board.link),
      turn: unwrapping(board.turn)
    },
    exports: {
      book: unwrapping(files.book),
      save: unwrapping(files.save),
      load: unwrapping(files.load)
    },
    music: {
      library: unwrapping(music.library),
      addFiles: unwrapping(music.addFiles),
      addLink: unwrapping(music.addLink),
      removeTrack: unwrapping(music.removeTrack),
      createPlaylist: unwrapping(music.createPlaylist),
      removePlaylist: unwrapping(music.removePlaylist),
      setInPlaylist: unwrapping(music.setInPlaylist),
      lookupLink: unwrapping(music.lookupLink),
      editTrack: unwrapping(music.editTrack),
      setDuration: unwrapping(music.setDuration),
      renamePlaylist: unwrapping(music.renamePlaylist),
      reorderPlaylist: unwrapping(music.reorderPlaylist)
    },
    vault: {
      scan: unwrapping(vault.scan),
      apply: unwrapping(vault.apply)
    },
    plot: {
      get: unwrapping(plot.get),
      add: unwrapping(plot.add),
      update: unwrapping(plot.update),
      move: unwrapping(plot.move),
      remove: unwrapping(plot.remove),
      assign: unwrapping(plot.assign),
      arrange: unwrapping(plot.arrange),
      moment: unwrapping(plot.moment)
    },
    tasks: {
      list: unwrapping(tasks.list),
      add: unwrapping(tasks.add),
      update: unwrapping(tasks.update),
      remove: unwrapping(tasks.remove)
    },
    sprints: {
      start: unwrapping(sprints.start),
      current: unwrapping(sprints.current),
      finish: unwrapping(sprints.finish),
      list: unwrapping(sprints.list)
    },
    snapshots: {
      list: unwrapping(snapshots.list),
      get: unwrapping(snapshots.get),
      create: unwrapping(snapshots.create),
      remove: unwrapping(snapshots.remove),
      restore: unwrapping(snapshots.restore)
    },
    bible: {
      list: unwrapping(bible.list),
      create: unwrapping(bible.create),
      get: unwrapping(bible.get),
      update: unwrapping(bible.update),
      rename: unwrapping(bible.rename),
      move: unwrapping(bible.move),
      delete: unwrapping(bible.delete),
      search: unwrapping(bible.search),
      appearances: unwrapping(bible.appearances),
      graph: unwrapping(bible.graph)
    },
    notes: {
      list: unwrapping(notes.list),
      create: unwrapping(notes.create),
      get: unwrapping(notes.get),
      rename: unwrapping(notes.rename),
      move: unwrapping(notes.move),
      transfer: unwrapping(notes.transfer),
      delete: unwrapping(notes.delete),
      saveBody: unwrapping(notes.saveBody),
      linkables: unwrapping(notes.linkables),
      backlinks: unwrapping(notes.backlinks),
      general: unwrapping(notes.general),
      createGeneral: unwrapping(notes.createGeneral),
      file: unwrapping(notes.file),
      unfile: unwrapping(notes.unfile),
      place: unwrapping(notes.place),
      search: unwrapping(notes.search),
      graph: unwrapping(notes.graph)
    },
    images: {
      list: unwrapping(images.list),
      add: unwrapping(images.add),
      caption: unwrapping(images.caption),
      remove: unwrapping(images.remove)
    },
    connections: {
      tags: unwrapping(connections.tags),
      setTags: unwrapping(connections.setTags),
      links: unwrapping(connections.links),
      link: unwrapping(connections.link),
      unlink: unwrapping(connections.unlink)
    }
  }
}
