import type { Migration } from '../migrate'

const SCHEMA = `
  ALTER TABLE projects ADD COLUMN page_size TEXT NOT NULL DEFAULT 'a4'
    CHECK (page_size IN ('a4', 'letter'));
`

export const pageSetup: Migration = {
  version: 16,
  name: 'page-setup',
  up(db) {
    db.exec(SCHEMA)
  }
}
