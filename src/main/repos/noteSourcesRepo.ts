import type { Db } from '../db/db'

export interface NoteSource {
  noteId: string
  key: string
  sourceHash: string
  bodyHash: string
}

export class NoteSourcesRepo {
  constructor(private readonly db: Db) {}

  forProject(projectId: string): NoteSource[] {
    return this.db
      .all<NoteSource>(
        `SELECT note_id AS noteId, source_key AS key, source_hash AS sourceHash,
                body_hash AS bodyHash
         FROM note_sources WHERE project_id = ?`,
        projectId
      )
      .map((row) => ({ ...row }))
  }

  save(projectId: string, source: NoteSource): void {
    this.db.run(
      `INSERT INTO note_sources (note_id, project_id, source_key, source_hash, body_hash)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (note_id) DO UPDATE SET
         source_key = excluded.source_key,
         source_hash = excluded.source_hash,
         body_hash = excluded.body_hash`,
      source.noteId,
      projectId,
      source.key,
      source.sourceHash,
      source.bodyHash
    )
  }

  rename(noteId: string, key: string): void {
    this.db.run('UPDATE note_sources SET source_key = ? WHERE note_id = ?', key, noteId)
  }
}
