import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE item_images (
    id TEXT NOT NULL PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    bytes BLOB NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX item_images_by_item ON item_images (item_id, position);
`

export const images: Migration = {
  version: 10,
  name: 'images',
  up(db) {
    db.exec(SCHEMA)
  }
}
