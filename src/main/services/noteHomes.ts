import type { Db } from '../db/db'
import { NoteFilingsRepo } from '../repos/noteFilingsRepo'
import type { ItemRow } from '../repos/itemsRepo'

export function homeOf(row: ItemRow, notes: ReadonlyMap<string, ItemRow>): string {
  let current = row
  for (let depth = 0; depth <= notes.size; depth += 1) {
    const parent = current.parentId ? notes.get(current.parentId) : undefined
    if (!parent) return current.parentId ?? ''
    current = parent
  }
  return ''
}

export const isNote = (row: ItemRow): boolean => row.typeKey === 'note' || row.typeKey === 'folder'

export function noteProfiles(db: Db, projectId: string, rows: ItemRow[]): Map<string, string[]> {
  const notes = new Map(rows.filter(isNote).map((row) => [row.id, row]))
  const filed = new NoteFilingsRepo(db).forProject(projectId)
  return new Map(
    [...notes.values()].map((row) => {
      const home = homeOf(row, notes)
      const others = (filed.get(row.id) ?? []).filter((profile) => profile !== home)
      return [row.id, home ? [home, ...others] : others]
    })
  )
}

export function rescueNotes(db: Db, projectId: string, profileId: string, rows: ItemRow[]): void {
  const notes = new Map(rows.filter(isNote).map((row) => [row.id, row]))
  const filings = new NoteFilingsRepo(db)
  const filed = filings.forProject(projectId)
  for (const row of notes.values()) {
    if (row.typeKey !== 'note' || homeOf(row, notes) !== profileId) continue
    const next = (filed.get(row.id) ?? []).find((other) => other !== profileId)
    if (!next) continue
    filings.remove(row.id, next)
    db.run('UPDATE items SET parent_id = ? WHERE id = ?', next, row.id)
  }
}
