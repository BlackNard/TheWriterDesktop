import type { WorkspaceLayout } from '@shared/types'
import type { Db } from '../db/db'

export interface StoredTemplate {
  id: string
  name: string
  layout: unknown
}

interface TemplateRow {
  id: string
  name: string
  layout: string
}

const SELECT_TEMPLATES = 'SELECT id, name, layout FROM layout_templates'

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function toStoredTemplate({ id, name, layout }: TemplateRow): StoredTemplate {
  return { id, name, layout: parseJson(layout) }
}

export class WorkspacesRepo {
  constructor(private readonly db: Db) {}

  findLayout(projectId: string): unknown {
    const row = this.db.get<{ layout: string }>(
      'SELECT layout FROM workspaces WHERE project_id = ?',
      projectId
    )
    return row && parseJson(row.layout)
  }

  saveLayout(projectId: string, layout: WorkspaceLayout, updatedAt: string): void {
    this.db.run(
      `INSERT INTO workspaces (project_id, layout, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (project_id) DO UPDATE SET layout = excluded.layout, updated_at = excluded.updated_at`,
      projectId,
      JSON.stringify(layout),
      updatedAt
    )
  }

  listTemplates(): StoredTemplate[] {
    return this.db
      .all<TemplateRow>(`${SELECT_TEMPLATES} ORDER BY created_at, rowid`)
      .map(toStoredTemplate)
  }

  findTemplate(id: string): StoredTemplate | undefined {
    const row = this.db.get<TemplateRow>(`${SELECT_TEMPLATES} WHERE id = ?`, id)
    return row && toStoredTemplate(row)
  }

  insertTemplate(id: string, name: string, layout: WorkspaceLayout, createdAt: string): void {
    this.db.run(
      'INSERT INTO layout_templates (id, name, layout, created_at) VALUES (?, ?, ?, ?)',
      id,
      name,
      JSON.stringify(layout),
      createdAt
    )
  }

  deleteTemplate(id: string): boolean {
    return this.db.run('DELETE FROM layout_templates WHERE id = ?', id).changes > 0
  }
}
