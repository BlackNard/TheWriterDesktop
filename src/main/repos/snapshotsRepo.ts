import type { Snapshot } from '@shared/types'
import type { Db } from '../db/db'

export interface SnapshotRow extends Snapshot {
  body: string
}

const SUMMARY = `id, item_id AS itemId, kind, name, word_count AS wordCount, created_at AS createdAt`

export class SnapshotsRepo {
  constructor(private readonly db: Db) {}

  list(itemId: string): Snapshot[] {
    return this.db
      .all<Snapshot>(`SELECT ${SUMMARY} FROM snapshots WHERE item_id = ? ORDER BY seq DESC`, itemId)
      .map((row) => ({ ...row }))
  }

  find(id: string): SnapshotRow | undefined {
    const row = this.db.get<SnapshotRow>(
      `SELECT ${SUMMARY}, body_json AS body FROM snapshots WHERE id = ?`,
      id
    )
    return row && { ...row }
  }

  insert(snapshot: SnapshotRow): void {
    this.db.run(
      `INSERT INTO snapshots (id, item_id, kind, name, body_json, word_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      snapshot.id,
      snapshot.itemId,
      snapshot.kind,
      snapshot.name,
      snapshot.body,
      snapshot.wordCount,
      snapshot.createdAt
    )
  }

  delete(id: string): void {
    this.db.run('DELETE FROM snapshots WHERE id = ?', id)
  }
}
