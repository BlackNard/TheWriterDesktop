import type { Idea } from '@shared/types'
import type { Db } from '../db/db'

const SELECT_IDEAS = `
  SELECT id, project_id AS projectId, text, created_at AS createdAt, updated_at AS updatedAt
  FROM ideas
`

export class IdeasRepo {
  constructor(private readonly db: Db) {}

  list(): Idea[] {
    return this.db
      .all<Idea>(`${SELECT_IDEAS} ORDER BY created_at DESC, rowid DESC`)
      .map((row) => ({ ...row }))
  }

  get(id: string): Idea | undefined {
    const row = this.db.get<Idea>(`${SELECT_IDEAS} WHERE id = ?`, id)
    return row && { ...row }
  }

  put(idea: Idea): void {
    this.db.run(
      `INSERT INTO ideas (id, project_id, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         project_id = excluded.project_id, text = excluded.text, updated_at = excluded.updated_at`,
      idea.id,
      idea.projectId,
      idea.text,
      idea.createdAt,
      idea.updatedAt
    )
  }

  detach(id: string): void {
    this.db.run('DELETE FROM idea_links WHERE first_id = ? OR second_id = ?', id, id)
    this.db.run("UPDATE idea_cards SET became_id = NULL, became_kind = '' WHERE idea_id = ?", id)
  }

  remove(id: string): void {
    this.db.run('DELETE FROM ideas WHERE id = ?', id)
  }
}
