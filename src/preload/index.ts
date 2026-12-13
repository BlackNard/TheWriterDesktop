import {
  CHANNELS,
  FLUSH_REPLY,
  FLUSH_REQUEST,
  type Bridge,
  type Channel,
  type IpcResult,
  type LifecycleBridge,
  type WriterApi
} from '@shared/ipc'
import { contextBridge, ipcRenderer } from 'electron'

function invoking<A extends unknown[], R>(channel: Channel): (...args: A) => Promise<IpcResult<R>> {
  return (...args) => ipcRenderer.invoke(channel, ...args)
}

const bridge: Bridge<WriterApi> = {
  projects: {
    list: invoking(CHANNELS.projectsList),
    get: invoking(CHANNELS.projectsGet),
    create: invoking(CHANNELS.projectsCreate),
    rename: invoking(CHANNELS.projectsRename),
    delete: invoking(CHANNELS.projectsDelete)
  },
  ideas: {
    list: invoking(CHANNELS.ideasList),
    keep: invoking(CHANNELS.ideasKeep)
  },
  library: {
    overview: invoking(CHANNELS.libraryOverview),
    update: invoking(CHANNELS.libraryUpdate),
    setCover: invoking(CHANNELS.librarySetCover),
    setWriter: invoking(CHANNELS.librarySetWriter),
    writer: invoking(CHANNELS.libraryWriter)
  },
  writing: {
    today: invoking(CHANNELS.writingToday),
    history: invoking(CHANNELS.writingHistory),
    edited: invoking(CHANNELS.writingEdited)
  },
  workspace: {
    get: invoking(CHANNELS.workspaceGet),
    save: invoking(CHANNELS.workspaceSave),
    enableModule: invoking(CHANNELS.workspaceEnableModule),
    listTemplates: invoking(CHANNELS.workspaceListTemplates),
    saveTemplate: invoking(CHANNELS.workspaceSaveTemplate),
    deleteTemplate: invoking(CHANNELS.workspaceDeleteTemplate),
    applyTemplate: invoking(CHANNELS.workspaceApplyTemplate)
  },
  settings: {
    get: invoking(CHANNELS.settingsGet),
    set: invoking(CHANNELS.settingsSet)
  },
  backups: {
    runNow: invoking(CHANNELS.backupsRunNow),
    list: invoking(CHANNELS.backupsList),
    openFolder: invoking(CHANNELS.backupsOpenFolder)
  },
  startup: {
    warnings: invoking(CHANNELS.startupWarnings)
  },
  updates: {
    state: invoking(CHANNELS.updatesState),
    check: invoking(CHANNELS.updatesCheck),
    download: invoking(CHANNELS.updatesDownload),
    install: invoking(CHANNELS.updatesInstall)
  },
  manuscript: {
    list: invoking(CHANNELS.manuscriptList),
    get: invoking(CHANNELS.manuscriptGet),
    create: invoking(CHANNELS.manuscriptCreate),
    update: invoking(CHANNELS.manuscriptUpdate),
    move: invoking(CHANNELS.manuscriptMove),
    delete: invoking(CHANNELS.manuscriptDelete),
    saveBody: invoking(CHANNELS.manuscriptSaveBody),
    freePage: invoking(CHANNELS.manuscriptFreePage),
    makeChapter: invoking(CHANNELS.manuscriptMakeChapter),
    groupScenes: invoking(CHANNELS.manuscriptGroupScenes),
    ungroup: invoking(CHANNELS.manuscriptUngroup),
    search: invoking(CHANNELS.manuscriptSearch)
  },
  board: {
    get: invoking(CHANNELS.boardGet),
    place: invoking(CHANNELS.boardPlace),
    link: invoking(CHANNELS.boardLink),
    turn: invoking(CHANNELS.boardTurn)
  },
  exports: {
    book: invoking(CHANNELS.exportsBook),
    save: invoking(CHANNELS.exportsSave),
    load: invoking(CHANNELS.exportsLoad)
  },
  music: {
    library: invoking(CHANNELS.musicLibrary),
    addFiles: invoking(CHANNELS.musicAddFiles),
    addLink: invoking(CHANNELS.musicAddLink),
    removeTrack: invoking(CHANNELS.musicRemoveTrack),
    createPlaylist: invoking(CHANNELS.musicCreatePlaylist),
    removePlaylist: invoking(CHANNELS.musicRemovePlaylist),
    setInPlaylist: invoking(CHANNELS.musicSetInPlaylist),
    lookupLink: invoking(CHANNELS.musicLookupLink),
    editTrack: invoking(CHANNELS.musicEditTrack),
    setDuration: invoking(CHANNELS.musicSetDuration),
    renamePlaylist: invoking(CHANNELS.musicRenamePlaylist),
    reorderPlaylist: invoking(CHANNELS.musicReorderPlaylist)
  },
  vault: {
    scan: invoking(CHANNELS.vaultScan),
    apply: invoking(CHANNELS.vaultApply)
  },
  plot: {
    get: invoking(CHANNELS.plotGet),
    add: invoking(CHANNELS.plotAdd),
    update: invoking(CHANNELS.plotUpdate),
    move: invoking(CHANNELS.plotMove),
    remove: invoking(CHANNELS.plotRemove),
    assign: invoking(CHANNELS.plotAssign),
    arrange: invoking(CHANNELS.plotArrange),
    moment: invoking(CHANNELS.plotMoment)
  },
  tasks: {
    list: invoking(CHANNELS.tasksList),
    add: invoking(CHANNELS.tasksAdd),
    update: invoking(CHANNELS.tasksUpdate),
    remove: invoking(CHANNELS.tasksRemove)
  },
  sprints: {
    start: invoking(CHANNELS.sprintsStart),
    current: invoking(CHANNELS.sprintsCurrent),
    finish: invoking(CHANNELS.sprintsFinish),
    list: invoking(CHANNELS.sprintsList)
  },
  snapshots: {
    list: invoking(CHANNELS.snapshotsList),
    get: invoking(CHANNELS.snapshotsGet),
    create: invoking(CHANNELS.snapshotsCreate),
    remove: invoking(CHANNELS.snapshotsRemove),
    restore: invoking(CHANNELS.snapshotsRestore)
  },
  bible: {
    list: invoking(CHANNELS.bibleList),
    create: invoking(CHANNELS.bibleCreate),
    get: invoking(CHANNELS.bibleGet),
    update: invoking(CHANNELS.bibleUpdate),
    rename: invoking(CHANNELS.bibleRename),
    move: invoking(CHANNELS.bibleMove),
    delete: invoking(CHANNELS.bibleDelete),
    search: invoking(CHANNELS.bibleSearch),
    appearances: invoking(CHANNELS.bibleAppearances),
    graph: invoking(CHANNELS.bibleGraph)
  },
  notes: {
    list: invoking(CHANNELS.notesList),
    create: invoking(CHANNELS.notesCreate),
    get: invoking(CHANNELS.notesGet),
    rename: invoking(CHANNELS.notesRename),
    move: invoking(CHANNELS.notesMove),
    transfer: invoking(CHANNELS.notesTransfer),
    delete: invoking(CHANNELS.notesDelete),
    saveBody: invoking(CHANNELS.notesSaveBody),
    linkables: invoking(CHANNELS.notesLinkables),
    backlinks: invoking(CHANNELS.notesBacklinks),
    general: invoking(CHANNELS.notesGeneral),
    createGeneral: invoking(CHANNELS.notesCreateGeneral),
    file: invoking(CHANNELS.notesFile),
    unfile: invoking(CHANNELS.notesUnfile),
    place: invoking(CHANNELS.notesPlace),
    search: invoking(CHANNELS.notesSearch),
    graph: invoking(CHANNELS.notesGraph)
  },
  images: {
    list: invoking(CHANNELS.imagesList),
    add: invoking(CHANNELS.imagesAdd),
    caption: invoking(CHANNELS.imagesCaption),
    remove: invoking(CHANNELS.imagesRemove)
  },
  connections: {
    tags: invoking(CHANNELS.connectionsTags),
    setTags: invoking(CHANNELS.connectionsSetTags),
    links: invoking(CHANNELS.connectionsLinks),
    link: invoking(CHANNELS.connectionsLink),
    unlink: invoking(CHANNELS.connectionsUnlink)
  }
}

const lifecycle: LifecycleBridge = {
  onFlushRequest(listener) {
    const forward = (_event: unknown, id: number) => listener(id)
    ipcRenderer.on(FLUSH_REQUEST, forward)
    return () => {
      ipcRenderer.removeListener(FLUSH_REQUEST, forward)
    }
  },
  reportFlush: (id, saved) => ipcRenderer.send(FLUSH_REPLY, id, saved)
}

contextBridge.exposeInMainWorld('writer', bridge)
contextBridge.exposeInMainWorld('writerLifecycle', lifecycle)
