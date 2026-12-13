import type { UpdateService } from '../updates/updateService'
import { CHANNELS, INTERNAL_ERROR_MESSAGE, type Channel, type IpcResult } from '@shared/ipc'
import type { AppSettings, BackupInfo, BackupResult } from '@shared/types'
import { isRecord, ValidationError } from '@shared/validation'
import type { SettingsRepo } from '../repos/settingsRepo'
import type { BibleService } from '../services/bibleService'
import type { NotesService } from '../services/notesService'
import type { ProfileImageService } from '../services/profileImageService'
import type { ConnectionsService } from '../services/connectionsService'
import type { IdeasService } from '../services/ideasService'
import type { LibraryService } from '../services/libraryService'
import { NotFoundError } from '../services/errors'
import type { ManuscriptService } from '../services/manuscriptService'
import type { IdeaBoardService } from '../services/ideaBoardService'
import type { ExportService } from '../export/exportService'
import type { MusicService } from '../music/musicService'
import type { VaultService } from '../vault/vaultService'
import type { PlotService } from '../services/plotService'
import type { ProjectService } from '../services/projectService'
import type { SnapshotService } from '../services/snapshotService'
import type { SprintService } from '../services/sprintService'
import type { TaskService } from '../services/taskService'
import type { WorkspaceService } from '../services/workspaceService'

export type IpcHandler = (...args: unknown[]) => Promise<IpcResult<unknown>>

export interface HandlerDeps {
  projects: ProjectService
  library: LibraryService
  ideas: IdeasService
  workspace: WorkspaceService
  settings: SettingsRepo
  manuscript: ManuscriptService
  snapshots: SnapshotService
  tasks: TaskService
  plot: PlotService
  board: IdeaBoardService
  sprints: SprintService
  connections: ConnectionsService
  bible: BibleService
  images: ProfileImageService
  notes: NotesService
  backups: {
    runNow(): Promise<BackupResult>
    list(): BackupInfo[]
    openFolder(): Promise<void>
  }
  warnings: () => string[]
  updates: Pick<UpdateService, 'state' | 'check' | 'download' | 'install'>
  vault: Pick<VaultService, 'scan' | 'apply'>
  music: Pick<
    MusicService,
    | 'library'
    | 'addFiles'
    | 'addLink'
    | 'removeTrack'
    | 'createPlaylist'
    | 'removePlaylist'
    | 'setInPlaylist'
    | 'lookupLink'
    | 'editTrack'
    | 'setDuration'
    | 'renamePlaylist'
    | 'reorderPlaylist'
  >
  exports: Pick<ExportService, 'book' | 'save' | 'load'>
  onInternalError?: (error: unknown) => void
}

type Report = (error: unknown) => void

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new ValidationError(`${name} must be text`)
  return value
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ValidationError(`${name} must be an object`)
  return value
}

function toFailure(error: unknown, report: Report): IpcResult<never> {
  if (error instanceof ValidationError || error instanceof NotFoundError) {
    return { ok: false, error: { code: error.code, message: error.message } }
  }
  report(error)
  return {
    ok: false,
    error: { code: 'internal', message: INTERNAL_ERROR_MESSAGE }
  }
}

function reporting(log: Report | undefined): Report {
  return (error) => {
    try {
      log?.(error)
    } catch {
      return
    }
  }
}

function handling(report: Report) {
  return (run: (...args: unknown[]) => unknown): IpcHandler =>
    async (...args) => {
      try {
        return { ok: true, value: await run(...args) }
      } catch (error) {
        return toFailure(error, report)
      }
    }
}

export function buildHandlers(deps: HandlerDeps): Record<Channel, IpcHandler> {
  const { projects, library, workspace, settings, manuscript, connections, backups, warnings } =
    deps
  const { ideas, snapshots, tasks, sprints, bible, images, notes, plot, board } = deps
  const report = reporting(deps.onInternalError)
  const handler = handling(report)
  const runBackup = async (): Promise<BackupResult> => {
    const result = await backups.runNow()
    if (result.ok) return result
    report(result.error)
    return { ok: false, error: INTERNAL_ERROR_MESSAGE }
  }
  const projectId = (value: unknown) => requireText(value, 'Project id')
  const templateId = (value: unknown) => requireText(value, 'Template id')
  const itemId = (value: unknown) => requireText(value, 'Item id')
  const snapshotId = (value: unknown) => requireText(value, 'Snapshot id')
  const markId = (value: unknown) => requireText(value, 'Beat or thread id')
  const taskId = (value: unknown) => requireText(value, 'To-do id')
  const sprintId = (value: unknown) => requireText(value, 'Sprint id')
  return {
    [CHANNELS.projectsList]: handler(() => projects.list()),
    [CHANNELS.projectsGet]: handler((id) => projects.get(projectId(id))),
    [CHANNELS.projectsCreate]: handler((input) => {
      const { title, blueprintId } = requireRecord(input, 'Project input')
      return projects.create({ title, blueprintId })
    }),
    [CHANNELS.projectsRename]: handler((id, title) => projects.rename(projectId(id), title)),
    [CHANNELS.projectsDelete]: handler((id) => projects.delete(projectId(id))),
    [CHANNELS.ideasList]: handler(() => ideas.list()),
    [CHANNELS.ideasKeep]: handler((id, project, text) => ideas.keep(id, project, text)),
    [CHANNELS.libraryOverview]: handler(() => library.overview()),
    [CHANNELS.libraryUpdate]: handler((id, patch) => library.update(projectId(id), patch)),
    [CHANNELS.librarySetCover]: handler((id, bytes) => library.setCover(projectId(id), bytes)),
    [CHANNELS.librarySetWriter]: handler((patch) => library.setWriter(patch)),
    [CHANNELS.libraryWriter]: handler(() => library.writer()),
    [CHANNELS.writingToday]: handler(() => library.today()),
    [CHANNELS.writingHistory]: handler((year) => library.history(year)),
    [CHANNELS.writingEdited]: handler((day) => library.edited(day)),
    [CHANNELS.workspaceGet]: handler((id) => workspace.get(projectId(id))),
    [CHANNELS.workspaceSave]: handler((id, layout) => workspace.save(projectId(id), layout)),
    [CHANNELS.workspaceEnableModule]: handler((id, moduleId) =>
      workspace.enableModule(projectId(id), moduleId)
    ),
    [CHANNELS.workspaceListTemplates]: handler(() => workspace.listTemplates()),
    [CHANNELS.workspaceSaveTemplate]: handler((id, name) =>
      workspace.saveTemplate(projectId(id), name)
    ),
    [CHANNELS.workspaceDeleteTemplate]: handler((id) => workspace.deleteTemplate(templateId(id))),
    [CHANNELS.workspaceApplyTemplate]: handler((id, template) =>
      workspace.applyTemplate(projectId(id), templateId(template))
    ),
    [CHANNELS.settingsGet]: handler(() => settings.get()),
    [CHANNELS.settingsSet]: handler((patch) =>
      settings.set(requireRecord(patch, 'Settings') as Partial<AppSettings>)
    ),
    [CHANNELS.backupsRunNow]: handler(runBackup),
    [CHANNELS.backupsList]: handler(() => backups.list()),
    [CHANNELS.backupsOpenFolder]: handler(() => backups.openFolder()),
    [CHANNELS.startupWarnings]: handler(() => warnings()),
    [CHANNELS.updatesState]: handler(() => deps.updates.state()),
    [CHANNELS.updatesCheck]: handler(() => deps.updates.check()),
    [CHANNELS.updatesDownload]: handler(() => deps.updates.download()),
    [CHANNELS.updatesInstall]: handler(() => deps.updates.install()),
    [CHANNELS.manuscriptList]: handler((id) => manuscript.list(projectId(id))),
    [CHANNELS.manuscriptGet]: handler((id) => manuscript.get(itemId(id))),
    [CHANNELS.manuscriptCreate]: handler((id, input) => manuscript.create(projectId(id), input)),
    [CHANNELS.manuscriptUpdate]: handler((id, patch) => manuscript.update(itemId(id), patch)),
    [CHANNELS.manuscriptMove]: handler((id, parentId, index) =>
      manuscript.move(itemId(id), parentId, index)
    ),
    [CHANNELS.manuscriptDelete]: handler((id) => manuscript.delete(itemId(id))),
    [CHANNELS.manuscriptSaveBody]: handler((id, body) => manuscript.saveBody(itemId(id), body)),
    [CHANNELS.manuscriptFreePage]: handler((id) => manuscript.freePage(projectId(id))),
    [CHANNELS.manuscriptMakeChapter]: handler((id, title) =>
      manuscript.makeChapter(projectId(id), title)
    ),
    [CHANNELS.manuscriptGroupScenes]: handler((id, sceneIds, title) =>
      manuscript.groupScenes(projectId(id), sceneIds, title)
    ),
    [CHANNELS.manuscriptUngroup]: handler((id) => manuscript.ungroup(itemId(id))),
    [CHANNELS.manuscriptSearch]: handler((id, query) =>
      manuscript.search(projectId(id), requireText(query, 'A search'))
    ),
    [CHANNELS.boardGet]: handler((id) => board.get(projectId(id))),
    [CHANNELS.boardPlace]: handler((id, patch) => board.place(itemId(id), patch)),
    [CHANNELS.boardLink]: handler((first, second, on) => board.link(itemId(first), second, on)),
    [CHANNELS.boardTurn]: handler((id, kind, owner) => board.turn(itemId(id), kind, owner)),
    [CHANNELS.exportsBook]: handler((id, request) => deps.exports.book(projectId(id), request)),
    [CHANNELS.exportsSave]: handler((id) => deps.exports.save(projectId(id))),
    [CHANNELS.exportsLoad]: handler(() => deps.exports.load()),
    [CHANNELS.musicLibrary]: handler(() => deps.music.library()),
    [CHANNELS.musicAddFiles]: handler(() => deps.music.addFiles()),
    [CHANNELS.musicAddLink]: handler((url, title, artist) => deps.music.addLink(url, title, artist)),
    [CHANNELS.musicRemoveTrack]: handler((id) => deps.music.removeTrack(itemId(id))),
    [CHANNELS.musicCreatePlaylist]: handler((name) => deps.music.createPlaylist(name)),
    [CHANNELS.musicRemovePlaylist]: handler((id) => deps.music.removePlaylist(itemId(id))),
    [CHANNELS.musicSetInPlaylist]: handler((id, track, on) =>
      deps.music.setInPlaylist(itemId(id), track, on)
    ),
    [CHANNELS.musicLookupLink]: handler((url) => deps.music.lookupLink(url)),
    [CHANNELS.musicEditTrack]: handler((id, title, artist) =>
      deps.music.editTrack(itemId(id), title, artist)
    ),
    [CHANNELS.musicSetDuration]: handler((id, seconds) => deps.music.setDuration(itemId(id), seconds)),
    [CHANNELS.musicRenamePlaylist]: handler((id, name) => deps.music.renamePlaylist(itemId(id), name)),
    [CHANNELS.musicReorderPlaylist]: handler((id, order) =>
      deps.music.reorderPlaylist(itemId(id), order)
    ),
    [CHANNELS.notesTransfer]: handler((id, owner) => deps.notes.transfer(itemId(id), owner)),
    [CHANNELS.vaultScan]: handler(() => deps.vault.scan()),
    [CHANNELS.vaultApply]: handler((project) => deps.vault.apply(projectId(project))),
    [CHANNELS.notesGeneral]: handler((id) => deps.notes.general(projectId(id))),
    [CHANNELS.notesCreateGeneral]: handler((id, input) =>
      deps.notes.createGeneral(projectId(id), input)
    ),
    [CHANNELS.notesFile]: handler((id, profile) => deps.notes.file(itemId(id), itemId(profile))),
    [CHANNELS.notesUnfile]: handler((id, profile) =>
      deps.notes.unfile(itemId(id), itemId(profile))
    ),
    [CHANNELS.notesPlace]: handler((id, folder) => deps.notes.place(itemId(id), folder)),
    [CHANNELS.notesSearch]: handler((id, query) => deps.notes.search(projectId(id), query)),
    [CHANNELS.notesGraph]: handler((id) => deps.notes.graph(projectId(id))),
    [CHANNELS.plotGet]: handler((id) => plot.get(projectId(id))),
    [CHANNELS.plotAdd]: handler((id, kind, titles) => plot.add(projectId(id), kind, titles)),
    [CHANNELS.plotUpdate]: handler((id, patch) => plot.update(markId(id), patch)),
    [CHANNELS.plotMove]: handler((id, step) => plot.move(markId(id), step)),
    [CHANNELS.plotRemove]: handler((id) => plot.remove(markId(id))),
    [CHANNELS.plotAssign]: handler((id, item, on) => plot.assign(markId(id), item, on)),
    [CHANNELS.plotArrange]: handler((id, ids) => plot.arrange(projectId(id), ids)),
    [CHANNELS.plotMoment]: handler((id, text) => plot.moment(itemId(id), text)),
    [CHANNELS.tasksList]: handler((id) => tasks.list(projectId(id))),
    [CHANNELS.tasksAdd]: handler((id, text) => tasks.add(projectId(id), text)),
    [CHANNELS.tasksUpdate]: handler((id, patch) => tasks.update(taskId(id), patch)),
    [CHANNELS.tasksRemove]: handler((id) => tasks.remove(taskId(id))),
    [CHANNELS.sprintsStart]: handler((id, plan) =>
      sprints.start(projectId(id), requireRecord(plan, 'A sprint'))
    ),
    [CHANNELS.sprintsCurrent]: handler(() => sprints.current()),
    [CHANNELS.sprintsFinish]: handler((id) => sprints.finish(sprintId(id))),
    [CHANNELS.sprintsList]: handler((id) => sprints.list(projectId(id))),
    [CHANNELS.snapshotsList]: handler((id) => snapshots.list(itemId(id))),
    [CHANNELS.snapshotsGet]: handler((id) => snapshots.get(snapshotId(id))),
    [CHANNELS.snapshotsCreate]: handler((id, name) => snapshots.create(itemId(id), name)),
    [CHANNELS.snapshotsRemove]: handler((id) => snapshots.remove(snapshotId(id))),
    [CHANNELS.snapshotsRestore]: handler((id) => snapshots.restore(snapshotId(id))),
    [CHANNELS.bibleList]: handler((id) => bible.list(projectId(id))),
    [CHANNELS.bibleCreate]: handler((id, input) => bible.create(projectId(id), input)),
    [CHANNELS.bibleGet]: handler((id) => bible.get(itemId(id))),
    [CHANNELS.bibleUpdate]: handler((id, patch) => bible.update(itemId(id), patch)),
    [CHANNELS.notesList]: handler((id) => notes.list(itemId(id))),
    [CHANNELS.notesCreate]: handler((id, input) => notes.create(itemId(id), input)),
    [CHANNELS.notesGet]: handler((id) => notes.get(itemId(id))),
    [CHANNELS.notesRename]: handler((id, title) => notes.rename(itemId(id), title)),
    [CHANNELS.notesMove]: handler((id, folder) => notes.move(itemId(id), folder)),
    [CHANNELS.notesDelete]: handler((id) => notes.delete(itemId(id))),
    [CHANNELS.notesSaveBody]: handler((id, body) => notes.saveBody(itemId(id), body)),
    [CHANNELS.notesLinkables]: handler((id) => notes.linkables(projectId(id))),
    [CHANNELS.notesBacklinks]: handler((id) => notes.backlinks(itemId(id))),
    [CHANNELS.imagesList]: handler((id) => images.list(itemId(id))),
    [CHANNELS.imagesAdd]: handler((id, bytes, caption) => images.add(itemId(id), bytes, caption)),
    [CHANNELS.imagesCaption]: handler((id, caption) =>
      images.setCaption(requireText(id, 'Picture id'), caption)
    ),
    [CHANNELS.imagesRemove]: handler((id) => images.remove(requireText(id, 'Picture id'))),
    [CHANNELS.bibleRename]: handler((id, title) => bible.rename(itemId(id), title)),
    [CHANNELS.bibleMove]: handler((id, parentId) => bible.move(itemId(id), parentId)),
    [CHANNELS.bibleDelete]: handler((id) => bible.delete(itemId(id))),
    [CHANNELS.bibleSearch]: handler((id, query) =>
      bible.search(projectId(id), requireText(query, 'A search'))
    ),
    [CHANNELS.bibleAppearances]: handler((id) => bible.appearances(itemId(id))),
    [CHANNELS.bibleGraph]: handler((id) => bible.graph(projectId(id))),
    [CHANNELS.connectionsTags]: handler((id) => connections.tags(itemId(id))),
    [CHANNELS.connectionsSetTags]: handler((id, tags) => connections.setTags(itemId(id), tags)),
    [CHANNELS.connectionsLinks]: handler((id) => connections.links(itemId(id))),
    [CHANNELS.connectionsLink]: handler((source, target, label) =>
      connections.link(itemId(source), itemId(target), label)
    ),
    [CHANNELS.connectionsUnlink]: handler((source, target, label) =>
      connections.unlink(itemId(source), itemId(target), label)
    )
  }
}
