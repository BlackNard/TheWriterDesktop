import type { Task } from '@shared/types'
import type { Db } from '../db/db'

type Row = Omit<Task, 'done'> & { done: number }

const SELECT = `
  SELECT id, project_id AS projectId, text, done, created_at AS createdAt, updated_at AS updatedAt
  FROM tasks
`

const toTask = (row: Row): Task => ({ ...row, done: row.done === 1 })

export class TasksRepo {
  constructor(private readonly db: Db) {}

  list(projectId: string): Task[] {
    return this.db
      .all<Row>(`${SELECT} WHERE project_id = ? ORDER BY done, seq`, projectId)
      .map(toTask)
  }

  find(id: string): Task | undefined {
    const row = this.db.get<Row>(`${SELECT} WHERE id = ?`, id)
    return row && toTask(row)
  }

  insert(task: Task): void {
    this.db.run(
      `INSERT INTO tasks (id, project_id, text, done, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      task.id,
      task.projectId,
      task.text,
      Number(task.done),
      task.createdAt,
      task.updatedAt
    )
  }

  update(task: Task): void {
    this.db.run(
      'UPDATE tasks SET text = ?, done = ?, updated_at = ? WHERE id = ?',
      task.text,
      Number(task.done),
      task.updatedAt,
      task.id
    )
  }

  delete(id: string): void {
    this.db.run('DELETE FROM tasks WHERE id = ?', id)
  }
}
