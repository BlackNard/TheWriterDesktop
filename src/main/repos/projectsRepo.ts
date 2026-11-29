import type { Project } from '@shared/types'
import type { Db } from '../db/db'

const SELECT_PROJECTS = `
  SELECT id, title, blueprint_id AS blueprintId, summary, language,
         created_at AS createdAt, updated_at AS updatedAt
  FROM projects
`

export class ProjectsRepo {
  constructor(private readonly db: Db) {}

  list(): Project[] {
    return this.db
      .all<Project>(`${SELECT_PROJECTS} ORDER BY updated_at DESC, created_at DESC, rowid DESC`)
      .map((row) => ({ ...row }))
  }

  find(id: string): Project | undefined {
    const row = this.db.get<Project>(`${SELECT_PROJECTS} WHERE id = ?`, id)
    return row && { ...row }
  }

  insert(project: Project): void {
    this.db.run(
      `INSERT INTO projects (id, title, blueprint_id, summary, language, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      project.id,
      project.title,
      project.blueprintId,
      project.summary,
      project.language,
      project.createdAt,
      project.updatedAt
    )
  }

  touch(id: string, updatedAt: string): void {
    this.db.run('UPDATE projects SET updated_at = ? WHERE id = ?', updatedAt, id)
  }

  rename(id: string, title: string, updatedAt: string): boolean {
    const { changes } = this.db.run(
      'UPDATE projects SET title = ?, updated_at = ? WHERE id = ?',
      title,
      updatedAt,
      id
    )
    return changes > 0
  }

  delete(id: string): boolean {
    return this.db.run('DELETE FROM projects WHERE id = ?', id).changes > 0
  }
}
