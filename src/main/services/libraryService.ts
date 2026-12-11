import { randomUUID } from 'node:crypto'
import { isDay, localDay, NOVEL_LIMITS, streaks } from '@shared/novel'
import { isPageSize } from '@shared/pageSetup'
import type {
  EditedChapter,
  LibraryOverview,
  Novel,
  Writer,
  WritingHistory,
  WritingToday
} from '@shared/types'
import { isRecord, normalizeTitle, rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { LibraryRepo, type ChapterRow, type NovelRow } from '../repos/libraryRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import { dataUrl, toPicture, type PrepareImage } from './pictures'

const NOVEL_KEYS: readonly string[] = [
  'title',
  'genre',
  'period',
  'targetWords',
  'deadline',
  'summary',
  'pageSize'
]
const WRITER_KEYS: readonly string[] = ['name', 'dailyGoal']

function requirePatch(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isRecord(raw) || Object.keys(raw).some((key) => !keys.includes(key))) {
    throw new ValidationError('Unknown changes')
  }
  return raw
}

function requireShort(raw: unknown, limit: number, name: string): string {
  if (typeof raw !== 'string' || raw.length > limit) {
    throw new ValidationError(`${name} must be text of at most ${limit} characters`)
  }
  return rejectNull(raw)
}

function requireCount(raw: unknown, limit: number, name: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > limit) {
    throw new ValidationError(`${name} must be a whole number up to ${limit}`)
  }
  return raw
}

function requireDeadline(raw: unknown): string {
  if (raw === '' || (typeof raw === 'string' && isDay(raw))) return raw
  throw new ValidationError('A deadline must be a day or empty')
}

export class LibraryService {
  private readonly repo: LibraryRepo
  private readonly now: () => Date
  private readonly newId: () => string
  private readonly prepareImage: PrepareImage

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string; prepareImage?: PrepareImage } = {}
  ) {
    this.repo = new LibraryRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
    this.prepareImage = deps.prepareImage ?? ((bytes) => bytes)
  }

  overview(): LibraryOverview {
    const today = localDay(this.now())
    const chapters = this.repo.chapters()
    return {
      today,
      wordsToday: this.repo.wordsOn(today),
      ...streaks(this.repo.writingDays(), today),
      writer: this.writer(),
      novels: this.repo.novels().map((row) => this.describe(row, chapters))
    }
  }

  history(year: unknown): WritingHistory {
    if (typeof year !== 'number' || !Number.isInteger(year) || year < 1970 || year > 9999) {
      throw new ValidationError('A year is a whole number')
    }
    return { year, days: this.repo.history(year) }
  }

  edited(day: unknown): EditedChapter[] {
    if (typeof day !== 'string' || !isDay(day)) throw new ValidationError('A day is needed')
    return this.repo.editedOn(day)
  }

  today(): WritingToday {
    return {
      wordsToday: this.repo.wordsOn(localDay(this.now())),
      dailyGoal: this.writer().dailyGoal
    }
  }

  update(id: string, patch: unknown): Novel {
    const row = this.require(id)
    const changes = requirePatch(patch, NOVEL_KEYS)
    if (Object.keys(changes).length === 0) return this.describe(row)
    const { title, genre, period, targetWords, deadline, summary, pageSize } = changes
    if (title !== undefined) row.title = normalizeTitle(title)
    if (genre !== undefined) row.genre = requireShort(genre, NOVEL_LIMITS.genre, 'Genre').trim()
    if (period !== undefined) {
      row.period = requireShort(period, NOVEL_LIMITS.period, 'Period').trim()
    }
    if (summary !== undefined) row.summary = requireShort(summary, NOVEL_LIMITS.summary, 'Summary')
    if (targetWords !== undefined) {
      row.targetWords = requireCount(targetWords, NOVEL_LIMITS.targetWords, 'Target')
    }
    if (deadline !== undefined) row.deadline = requireDeadline(deadline)
    if (pageSize !== undefined) {
      if (!isPageSize(pageSize)) throw new ValidationError('A page size is A4 or Letter')
      row.pageSize = pageSize
    }
    row.updatedAt = this.now().toISOString()
    this.repo.save(row)
    return this.describe(row)
  }

  setCover(id: string, bytes: unknown): Novel {
    const row = this.require(id)
    const picture = bytes === null ? null : toPicture(bytes, this.prepareImage)
    this.db.transaction(() => {
      row.updatedAt = this.now().toISOString()
      this.repo.removeCover(row.id)
      if (picture) this.repo.addCover(this.newId(), row.id, picture, row.updatedAt)
      this.repo.save(row)
    })
    return this.describe(row)
  }

  setWriter(patch: unknown): Writer {
    const { name, dailyGoal } = requirePatch(patch, WRITER_KEYS)
    const nextName =
      name === undefined ? undefined : requireShort(name, NOVEL_LIMITS.name, 'Name').trim()
    const nextGoal =
      dailyGoal === undefined
        ? undefined
        : requireCount(dailyGoal, NOVEL_LIMITS.dailyGoal, 'Daily goal')
    this.db.transaction(() => {
      if (nextName !== undefined) this.repo.setSetting('name', nextName)
      if (nextGoal !== undefined) this.repo.setSetting('dailyGoal', String(nextGoal))
    })
    return this.writer()
  }

  writer(): Writer {
    const goal = Number(this.repo.setting('dailyGoal') ?? 0)
    return {
      name: this.repo.setting('name') ?? '',
      dailyGoal: Number.isInteger(goal) && goal > 0 && goal <= NOVEL_LIMITS.dailyGoal ? goal : 0
    }
  }

  private describe(row: NovelRow, chapters: ChapterRow[] = this.repo.chapters()): Novel {
    const { lastChapterId, ...novel } = row
    const own = chapters.filter((chapter) => chapter.projectId === row.id)
    const last = own.findIndex((chapter) => chapter.id === lastChapterId)
    const at = Math.max(last, 0)
    const cover = this.repo.cover(row.id)
    return {
      ...novel,
      words: own.reduce((total, chapter) => total + chapter.wordCount, 0),
      chapters: own.length,
      continueAt: own[at] ? { id: own[at].id, title: own[at].title, number: at + 1 } : null,
      cover: cover ? dataUrl(cover) : null
    }
  }

  private require(id: string): NovelRow {
    const row = this.repo.novel(requireId(id))
    if (!row) throw new NotFoundError(`Unknown project: ${String(id)}`)
    return row
  }
}
