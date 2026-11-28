import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { detectLanguage } from '@shared/language'
import { ensureDailyBackup, listBackups, preMigrationBackup, pruneBackups } from './backup'
import { DatabaseOpenError, openDatabase, type Db, type SqlParam } from './db/db'
import { currentVersion, NewerSchemaError, runMigrations, type Migration } from './db/migrate'
import { MIGRATIONS } from './db/migrations'
import { resolveDataPaths, type DataPaths } from './paths'
import { DEFAULT_SETTINGS, SettingsRepo } from './repos/settingsRepo'
import { ProjectService } from './services/projectService'
import { WorkspaceService } from './services/workspaceService'

export type StartupFailureKind =
  | 'newer-schema'
  | 'corrupt'
  | 'backup-failed'
  | 'migration-failed'
  | 'unexpected'

export interface AppServices {
  projects: ProjectService
  workspace: WorkspaceService
  settings: SettingsRepo
}

export type BootstrapResult =
  | { ok: true; db: Db; services: AppServices; warnings: string[]; paths: DataPaths }
  | { ok: false; kind: StartupFailureKind; message: string; backupsDir: string }

export interface BootstrapOptions {
  userDataDir: string
  now?: () => Date
  locale?: string
  migrations?: Migration[]
}

const EXPLANATIONS: Record<StartupFailureKind, string> = {
  'newer-schema':
    'Your library was saved by a newer version of TheWriter. Install that version to open it.',
  corrupt: 'Your library file is missing, damaged or cannot be opened.',
  'backup-failed': 'A safety backup could not be made, so your library was not upgraded.',
  'migration-failed': 'Your library could not be upgraded.',
  unexpected: 'Something unexpected went wrong while starting.'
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

    return { ok: true, db, services: buildServices(db, options.locale), warnings, paths }
  } catch (error) {
    closeQuietly(db)
    const kind = failureKind(error)
    return { ok: false, kind, message: `${EXPLANATIONS[kind]}\n${describe(error)}`, backupsDir }
  }
}

function assertLibraryNotLost(paths: DataPaths, warnings: string[]): void {
  const hasBackups = detectBackups(paths.backupsDir, warnings)
  const size = sizeOf(paths.dbFile)
  if (size === null && sizeOf(`${paths.dbFile}-wal`)) {
    throw new StartupError(
      'corrupt',
      `${paths.dbFile} is missing but its write-ahead log is still there`
    )
  }
  if (!size && hasBackups) {
    const state = size === null ? 'missing' : 'empty'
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
        const backup = await preMigrationBackup(db, backupsDir, info, now())
        if (!backup.ok) throw new StartupError('backup-failed', backup.error)
      }
    })
  } catch (error) {
    if (error instanceof StartupError || error instanceof NewerSchemaError) throw error
    throw new StartupError('migration-failed', describe(error), error)
  }
}

function buildServices(db: Db, locale = ''): AppServices {
  const settings = new SettingsRepo(db, { ...DEFAULT_SETTINGS, language: detectLanguage(locale) })
  return {
    projects: new ProjectService(db, { settings }),
    workspace: new WorkspaceService(db),
    settings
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
