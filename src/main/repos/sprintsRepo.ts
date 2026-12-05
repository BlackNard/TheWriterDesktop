import type { Sprint } from '@shared/types'
import type { Db } from '../db/db'

export type SprintRow = Sprint & { seenAt: string }

const SELECT = `
  SELECT id, project_id AS projectId, started_at AS startedAt, seconds,
    target_words AS targetWords, words, seen_at AS seenAt, ended_at AS endedAt
  FROM sprints
`

export class SprintsRepo {
  constructor(private readonly db: Db) {}

  open(): SprintRow | undefined {
    return this.db.get<SprintRow>(`${SELECT} WHERE ended_at IS NULL`)
  }

  find(id: string): SprintRow | undefined {
    return this.db.get<SprintRow>(`${SELECT} WHERE id = ?`, id)
  }

  finished(projectId: string, most: number): SprintRow[] {
    return this.db.all<SprintRow>(
      `${SELECT} WHERE project_id = ? AND ended_at IS NOT NULL ORDER BY seq DESC LIMIT ?`,
      projectId,
      most
    )
  }

  insert(sprint: SprintRow): void {
    this.db.run(
      `INSERT INTO sprints
         (id, project_id, started_at, seconds, target_words, words, seen_at, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      sprint.id,
      sprint.projectId,
      sprint.startedAt,
      sprint.seconds,
      sprint.targetWords,
      sprint.words,
      sprint.seenAt,
      sprint.endedAt
    )
  }

  count(id: string, words: number, seenAt: string): void {
    this.db.run('UPDATE sprints SET words = ?, seen_at = ? WHERE id = ?', words, seenAt, id)
  }

  end(id: string, endedAt: string): void {
    this.db.run('UPDATE sprints SET ended_at = ? WHERE id = ?', endedAt, id)
  }
}
