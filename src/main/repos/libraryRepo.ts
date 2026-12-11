import type { EditedChapter } from '@shared/types'
import type { NovelDetails, Project } from '@shared/types'
import type { Db } from '../db/db'

export interface NovelRow extends Project, NovelDetails {
  lastChapterId: string | null
}

export interface Picture {
  mime: string
  bytes: Uint8Array
}

export interface ChapterRow {
  id: string
  projectId: string
  title: string
  wordCount: number
}

const SELECT_NOVELS = `
  SELECT id, title, blueprint_id AS blueprintId, summary, language,
         created_at AS createdAt, updated_at AS updatedAt,
         genre, period, target_words AS targetWords, deadline,
         page_size AS pageSize, last_chapter_id AS lastChapterId
  FROM projects
`

export class LibraryRepo {
  constructor(private readonly db: Db) {}

  novels(): NovelRow[] {
    return this.db
      .all<NovelRow>(`${SELECT_NOVELS} ORDER BY updated_at DESC, created_at DESC, rowid DESC`)
      .map((row) => ({ ...row }))
  }

  novel(id: string): NovelRow | undefined {
    const row = this.db.get<NovelRow>(`${SELECT_NOVELS} WHERE id = ?`, id)
    return row && { ...row }
  }

  save(row: NovelRow): void {
    this.db.run(
      `UPDATE projects
       SET title = ?, summary = ?, genre = ?, period = ?, target_words = ?, deadline = ?,
           page_size = ?, updated_at = ?
       WHERE id = ?`,
      row.title,
      row.summary,
      row.genre,
      row.period,
      row.targetWords,
      row.deadline,
      row.pageSize,
      row.updatedAt,
      row.id
    )
  }

  chapters(): ChapterRow[] {
    return this.db.all<ChapterRow>(
      `SELECT id, project_id AS projectId, title, word_count AS wordCount
       FROM items
       WHERE kind = 'manuscript' AND type_key = 'chapter' AND parent_id IS NULL
       ORDER BY position, seq`
    )
  }

  wrote(projectId: string, chapterId: string): void {
    this.db.run('UPDATE projects SET last_chapter_id = ? WHERE id = ?', chapterId, projectId)
  }

  addWords(projectId: string, day: string, words: number): void {
    this.db.run(
      `INSERT INTO writing_days (project_id, day, words) VALUES (?, ?, ?)
       ON CONFLICT (project_id, day) DO UPDATE SET words = words + excluded.words`,
      projectId,
      day,
      words
    )
  }

  edited(day: string, chapterId: string): void {
    this.db.run(
      'INSERT INTO writing_day_chapters (day, chapter_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
      day,
      chapterId
    )
  }

  history(year: number): { day: string; words: number }[] {
    return this.db.all<{ day: string; words: number }>(
      `SELECT day, sum(words) AS words FROM writing_days
       WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`,
      `${year}-01-01`,
      `${year}-12-31`
    )
  }

  editedOn(day: string): EditedChapter[] {
    return this.db.all<EditedChapter>(
      `SELECT items.id AS chapterId, projects.id AS projectId, projects.title AS novel, items.title
       FROM writing_day_chapters
       JOIN items ON items.id = chapter_id
       JOIN projects ON projects.id = items.project_id
       WHERE day = ? ORDER BY projects.title, items.position`,
      day
    )
  }

  wordsOn(day: string): number {
    return this.db.get<{ words: number }>(
      'SELECT coalesce(sum(words), 0) AS words FROM writing_days WHERE day = ?',
      day
    )!.words
  }

  writingDays(): string[] {
    return this.db
      .all<{ day: string }>('SELECT DISTINCT day FROM writing_days WHERE words > 0 ORDER BY day')
      .map((row) => row.day)
  }

  cover(projectId: string): Picture | undefined {
    return this.db.get<Picture>(
      "SELECT mime, bytes FROM assets WHERE project_id = ? AND kind = 'cover'",
      projectId
    )
  }

  removeCover(projectId: string): void {
    this.db.run("DELETE FROM assets WHERE project_id = ? AND kind = 'cover'", projectId)
  }

  addCover(id: string, projectId: string, picture: Picture, createdAt: string): void {
    this.db.run(
      `INSERT INTO assets (id, project_id, kind, mime, bytes, created_at)
       VALUES (?, ?, 'cover', ?, ?, ?)`,
      id,
      projectId,
      picture.mime,
      picture.bytes,
      createdAt
    )
  }

  setting(key: string): string | undefined {
    const row = this.db.get<{ value: unknown }>('SELECT value FROM settings WHERE key = ?', key)
    return typeof row?.value === 'string' ? row.value : undefined
  }

  setSetting(key: string, value: string): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      value
    )
  }
}
