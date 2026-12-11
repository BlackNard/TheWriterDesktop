import type { Db } from '../db'

const LATER_COLUMNS = ['page_size']

export function rowsOf(db: Db, table: string): Record<string, unknown>[] {
  return db.all<Record<string, unknown>>(`SELECT * FROM ${table}`).map((row) => {
    const copy = { ...row }
    for (const column of LATER_COLUMNS) delete copy[column]
    return copy
  })
}
