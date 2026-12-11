import type { Migration } from '../migrate'

const SCHEMA = `
  ALTER TABLE tracks ADD COLUMN artist TEXT NOT NULL DEFAULT '';
  ALTER TABLE tracks ADD COLUMN duration REAL;
  ALTER TABLE playlist_tracks ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

  UPDATE playlist_tracks
  SET position = (
    SELECT count(*) FROM playlist_tracks AS earlier
    WHERE earlier.playlist_id = playlist_tracks.playlist_id
      AND earlier.rowid < playlist_tracks.rowid
  );
`

export const musicDetails: Migration = {
  version: 15,
  name: 'music-details',
  up(db) {
    db.exec(SCHEMA)
  }
}
