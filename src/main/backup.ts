import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { BackupInfo, BackupResult } from '@shared/types'
import type { Db } from './db/db'

export type { BackupInfo, BackupResult }

type BackupKind = BackupInfo['kind']

const NAME_PATTERNS: Record<BackupKind, RegExp> = {
  daily: /^daily-(\d{4})-(\d{2})-(\d{2})\.db$/,
  premigrate: /^premigrate-v\d+-to-v\d+-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})\.db$/,
  manual: /^manual-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})\.db$/,
  preupdate: /^preupdate-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})\.db$/
}
const KINDS = Object.keys(NAME_PATTERNS) as BackupKind[]
const KEPT: Record<BackupKind, number> = { daily: 7, premigrate: 5, manual: 10, preupdate: 5 }
const STARTING_VERSION = /^premigrate-v(\d+)-/
const SIDECAR_SUFFIXES = ['-journal', '-wal', '-shm']
const NO_FOLDER_CODES = ['ENOENT', 'ENOTDIR']
const LEFTOVER = /^(daily|premigrate|manual|preupdate)-.+\.db\.[0-9a-f-]{36}\.tmp(-journal|-wal|-shm)?$/
const LEFTOVER_AGE_MS = 6 * 60 * 60 * 1000

export async function createBackup(
  db: Db,
  dir: string,
  kind: BackupKind,
  now: Date,
  label?: string
): Promise<BackupResult> {
  let temporary: string | undefined
  try {
    const file = join(dir, backupName(kind, now, label))
    mkdirSync(dir, { recursive: true })
    temporary = `${file}.${randomUUID()}.tmp`
    await db.backupTo(temporary)
    if (!fileSize(temporary)) throw new Error(`The backup copy is missing or empty: ${temporary}`)
    makeSelfContained(temporary)
    for (const suffix of SIDECAR_SUFFIXES) rmSync(file + suffix, { force: true })
    renameSync(temporary, file)
    return { ok: true, file }
  } catch (error) {
    if (temporary) discard(temporary)
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function ensureDailyBackup(
  db: Db,
  dir: string,
  now: Date
): Promise<BackupResult | { ok: true; skipped: true }> {
  if (fileSize(join(dir, dailyName(now)))) return { ok: true, skipped: true }
  return createBackup(db, dir, 'daily', now)
}

export function preMigrationBackup(
  db: Db,
  dir: string,
  info: { from: number; to: number },
  now: Date
): Promise<BackupResult> {
  return createBackup(db, dir, 'premigrate', now, `v${info.from}-to-v${info.to}`)
}

export function pruneBackups(dir: string, now: Date = new Date()): void {
  let backups: BackupInfo[]
  try {
    backups = listBackups(dir)
  } catch {
    return
  }
  const past = backups.filter((backup) => Date.parse(backup.createdAt) <= now.getTime())
  for (const kind of KINDS) {
    const newestFirst = past.filter((backup) => backup.kind === kind)
    const surplus =
      kind === 'premigrate' ? surplusUpgradeCopies(newestFirst) : newestFirst.slice(KEPT[kind])
    for (const backup of surplus) removeIfPossible(backup.file)
  }
  removeLeftovers(dir, now)
}

function removeLeftovers(dir: string, now: Date): void {
  for (const name of readNames(dir).filter((entry) => LEFTOVER.test(entry))) {
    const file = join(dir, name)
    if (now.getTime() - modifiedAt(file) > LEFTOVER_AGE_MS) removeIfPossible(file)
  }
}

function modifiedAt(file: string): number {
  try {
    return statSync(file).mtimeMs
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

function surplusUpgradeCopies(newestFirst: BackupInfo[]): BackupInfo[] {
  const byVersion = new Map<number, BackupInfo[]>()
  for (const backup of newestFirst) {
    const version = Number(STARTING_VERSION.exec(basename(backup.file))?.[1])
    byVersion.set(version, [...(byVersion.get(version) ?? []), backup])
  }
  const kept = new Set(
    [...byVersion.values()]
      .slice(0, KEPT.premigrate)
      .flatMap((copies) => [copies[0], copies[copies.length - 1]])
  )
  return newestFirst.filter((backup) => !kept.has(backup))
}

export function listBackups(dir: string): BackupInfo[] {
  return readNames(dir)
    .flatMap((name) => {
      const parsed = parseName(name)
      if (!parsed) return []
      const file = join(dir, name)
      const sizeBytes = fileSize(file)
      if (!sizeBytes) return []
      const info: BackupInfo = { file, kind: parsed.kind, createdAt: parsed.createdAt, sizeBytes }
      return [{ info, order: parsed.order }]
    })
    .sort((a, b) => b.order.localeCompare(a.order))
    .map((entry) => entry.info)
}

function backupName(kind: BackupKind, now: Date, label?: string): string {
  const name = unvalidatedName(kind, now, label)
  if (parseName(name)?.kind !== kind) throw new Error(`Invalid ${kind} backup name: ${name}`)
  return name
}

function unvalidatedName(kind: BackupKind, now: Date, label?: string): string {
  if (kind === 'daily') return dailyName(now)
  if (kind === 'manual' || kind === 'preupdate') return `${kind}-${timestamp(now)}.db`
  return `premigrate-${label}-${timestamp(now)}.db`
}

function dailyName(now: Date): string {
  return `daily-${dateParts(now).join('-')}.db`
}

function timestamp(now: Date): string {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => pad(part, 2)).join('')
  return `${dateParts(now).join('')}-${time}-${pad(now.getMilliseconds(), 3)}`
}

function dateParts(now: Date): string[] {
  return [pad(now.getFullYear(), 4), pad(now.getMonth() + 1, 2), pad(now.getDate(), 2)]
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0')
}

function parseName(name: string): { kind: BackupKind; createdAt: string; order: string } | null {
  for (const kind of KINDS) {
    const match = NAME_PATTERNS[kind].exec(name)
    if (!match) continue
    const [year, month, day, hours = 0, minutes = 0, seconds = 0, millis = 0] = match.slice(1).map(Number)
    const order = match.slice(1).join('').padEnd(17, '0')
    const utc = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds, millis))
    if (utc.toISOString().replace(/\D/g, '') !== order) return null
    const createdAt = new Date(year, month - 1, day, hours, minutes, seconds, millis).toISOString()
    return { kind, createdAt, order }
  }
  return null
}

function readNames(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch (error) {
    if (NO_FOLDER_CODES.includes((error as NodeJS.ErrnoException).code ?? '')) return []
    throw error
  }
}

function fileSize(file: string): number | null {
  try {
    const stats = statSync(file)
    return stats.isFile() ? stats.size : null
  } catch {
    return null
  }
}

function makeSelfContained(file: string): void {
  const copy = new DatabaseSync(file)
  try {
    copy.exec('PRAGMA journal_mode = DELETE')
  } finally {
    copy.close()
  }
}

function discard(temporary: string): void {
  for (const suffix of ['', ...SIDECAR_SUFFIXES]) removeIfPossible(temporary + suffix)
}

function removeIfPossible(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    return
  }
}
