import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { detectLanguage } from '@shared/language'
import { ensureDailyBackup, listBackups, preMigrationBackup, pruneBackups } from './backup'
import { DatabaseOpenError, openDatabase, type Db, type SqlParam } from './db/db'
import { currentVersion, NewerSchemaError, runMigrations, type Migration } from './db/migrate'
import { MIGRATIONS } from './db/migrations'
import { resolveDataPaths, type DataPaths } from './paths'
import { DEFAULT_SETTINGS, SettingsRepo } from './repos/settingsRepo'
import { BibleService } from './services/bibleService'
import { NotesService } from './services/notesService'
import { ProfileImageService } from './services/profileImageService'
import { ConnectionsService } from './services/connectionsService'
import { IdeasService } from './services/ideasService'
import { LibraryService } from './services/libraryService'
import type { PrepareImage } from './services/pictures'
import { ManuscriptService } from './services/manuscriptService'
import { ProjectService } from './services/projectService'
import { SnapshotService } from './services/snapshotService'
import { SprintService } from './services/sprintService'
import { IdeaBoardService } from './services/ideaBoardService'
import { PlotService } from './services/plotService'
import { TaskService } from './services/taskService'
import { WorkspaceService } from './services/workspaceService'

export type StartupFailureKind =
  | 'newer-schema'
  | 'corrupt'
  | 'backup-failed'
  | 'migration-failed'
  | 'unexpected'

export interface AppServices {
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
}

export type BootstrapResult =
  | { ok: true; db: Db; services: AppServices; warnings: string[]; paths: DataPaths }
  | { ok: false; kind: StartupFailureKind; detail: string; backupsDir: string }

export interface BootstrapOptions {
  userDataDir: string
  now?: () => Date
  locale?: string
  migrations?: Migration[]
  prepareImage?: PrepareImage
  prepareGalleryImage?: PrepareImage
  report?(context: string, error: unknown): void
}

const MISSING_FILE_CODES = ['ENOENT', 'ENOTDIR']

class StartupError extends Error {
  constructor(
    readonly kind: StartupFailureKind,
    detail: string,
    cause?: unknown
  ) {
    super(detail, { cause })
    this.name = 'StartupError'
  }
}

export async function bootstrap(options: BootstrapOptions): Promise<BootstrapResult> {
  let backupsDir = ''
  let db: Db | undefined
  try {
    const paths = resolveDataPaths(options.userDataDir)
    backupsDir = paths.backupsDir
    const migrations = options.migrations ?? MIGRATIONS
    const now = options.now ?? (() => new Date())
    const warnings: string[] = []

    assertLibraryNotLost(paths, warnings)
    assertSupportedVersion(paths.dbFile, migrations)
    db = openDatabase(paths.dbFile)
    await migrate(db, migrations, backupsDir, now)

    const daily = await ensureDailyBackup(db, backupsDir, now())
    if (!daily.ok) warnings.push(`The daily backup failed: ${daily.error}`)
    pruneBackups(backupsDir, now())

    const services = buildServices(db, options)
    endAbandonedSprint(services.sprints, warnings)
    return { ok: true, db, services, warnings, paths }
  } catch (error) {
    closeQuietly(db)
    return { ok: false, kind: failureKind(error), detail: describe(error), backupsDir }
  }
}

function assertLibraryNotLost(paths: DataPaths, warnings: string[]): void {
  const hasBackups = detectBackups(paths.backupsDir, warnings)
  const size = sizeOf(paths.dbFile)
  if (size) return
  const state = size === null ? 'missing' : 'empty'
  if (sizeOf(`${paths.dbFile}-wal`)) {
    throw new StartupError(
      'corrupt',
      `${paths.dbFile} is ${state} but its write-ahead log is still there`
    )
  }
  if (hasBackups) {
    throw new StartupError('corrupt', `${paths.dbFile} is ${state} although backups exist`)
  }
}

function detectBackups(dir: string, warnings: string[]): boolean {
  try {
    return listBackups(dir).length > 0
  } catch (error) {
    warnings.push(`The backups could not be listed: ${describe(error)}`)
    return isFolder(dir)
  }
}

function sizeOf(file: string): number | null {
  try {
    return statSync(file).size
  } catch (error) {
    if (MISSING_FILE_CODES.includes((error as NodeJS.ErrnoException).code ?? '')) return null
    throw error
  }
}

function isFolder(dir: string): boolean {
  try {
    return statSync(dir).isDirectory()
  } catch {
    return false
  }
}

function assertSupportedVersion(file: string, migrations: Migration[]): void {
  const found = peekVersion(file)
  const supported = Math.max(0, ...migrations.map((migration) => migration.version))
  if (found !== null && found > supported) throw new NewerSchemaError(found, supported)
}

function peekVersion(file: string): number | null {
  let connection: DatabaseSync | undefined
  try {
    connection = new DatabaseSync(file, { readOnly: true })
    const reader = connection
    return currentVersion({
      get: <T>(sql: string, ...p: SqlParam[]) => reader.prepare(sql).get(...p) as T | undefined
    })
  } catch {
    return null
  } finally {
    connection?.close()
  }
}

async function migrate(
  db: Db,
  migrations: Migration[],
  backupsDir: string,
  now: () => Date
): Promise<void> {
  try {
    await runMigrations(db, migrations, {
      async beforeMigrate(info) {
        if (info.from === 0) return
        const time = now()
        const backup = await preMigrationBackup(db, backupsDir, info, time)
        if (!backup.ok) throw new StartupError('backup-failed', backup.error)
        pruneBackups(backupsDir, time)
      }
    })
  } catch (error) {
    if (error instanceof StartupError || error instanceof NewerSchemaError) throw error
    throw new StartupError('migration-failed', describe(error), error)
  }
}

function endAbandonedSprint(sprints: SprintService, warnings: string[]): void {
  try {
    sprints.recover()
  } catch (error) {
    warnings.push(`The unfinished writing sprint could not be ended: ${describe(error)}`)
  }
}

function buildServices(
  db: Db,
  { locale = '', prepareImage, prepareGalleryImage, report }: BootstrapOptions
): AppServices {
  const settings = new SettingsRepo(db, { ...DEFAULT_SETTINGS, language: detectLanguage(locale) })
  const bible = new BibleService(db)
  const notes = new NotesService(db)
  const manuscript = new ManuscriptService(db, {
    onSprintFailure: (error) => report?.('could not count words for the sprint', error)
  })
  return {
    projects: new ProjectService(db, { settings }),
    library: new LibraryService(db, { prepareImage }),
    ideas: new IdeasService(db),
    workspace: new WorkspaceService(db),
    settings,
    manuscript,
    snapshots: new SnapshotService(db, manuscript),
    tasks: new TaskService(db),
    plot: new PlotService(db),
    sprints: new SprintService(db),
    connections: new ConnectionsService(db),
    bible,
    images: new ProfileImageService(db, { prepareImage: prepareGalleryImage }),
    notes,
    board: new IdeaBoardService(db, { manuscript, bible, notes })
  }
}

function failureKind(error: unknown): StartupFailureKind {
  if (error instanceof StartupError) return error.kind
  if (error instanceof NewerSchemaError) return 'newer-schema'
  if (error instanceof DatabaseOpenError) return 'corrupt'
  return 'unexpected'
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  if (error instanceof StartupError || !(error.cause instanceof Error)) return error.message
  return `${error.message}: ${error.cause.message}`
}

function closeQuietly(db: Db | undefined): void {
  try {
    db?.close()
  } catch {
    return
  }
}
