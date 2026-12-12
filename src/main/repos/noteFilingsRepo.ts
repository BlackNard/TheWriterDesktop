import type { Db } from '../db/db'

export class NoteFilingsRepo {
  constructor(private readonly db: Db) {}

  forProject(projectId: string): Map<string, string[]> {
    const rows = this.db.all<{ noteId: string; profileId: string }>(
      `SELECT f.note_id AS noteId, f.profile_id AS profileId
       FROM note_filings f JOIN items i ON i.id = f.note_id
       WHERE i.project_id = ? ORDER BY f.rowid`,
      projectId
    )
    const found = new Map<string, string[]>()
    for (const { noteId, profileId } of rows) {
      found.set(noteId, [...(found.get(noteId) ?? []), profileId])
    }
    return found
  }

  add(noteId: string, profileId: string): void {
    this.db.run(
      'INSERT OR IGNORE INTO note_filings (note_id, profile_id) VALUES (?, ?)',
      noteId,
      profileId
    )
  }

  remove(noteId: string, profileId: string): void {
    this.db.run(
      'DELETE FROM note_filings WHERE note_id = ? AND profile_id = ?',
      noteId,
      profileId
    )
  }
}
