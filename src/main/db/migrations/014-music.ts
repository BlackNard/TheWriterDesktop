import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE tracks (
    id TEXT NOT NULL PRIMARY KEY,
    title TEXT NOT NULL,
    file TEXT,
    url TEXT,
    CHECK ((file IS NULL) <> (url IS NULL))
  );

  CREATE TABLE playlists (
    id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL
  );

  CREATE TABLE playlist_tracks (
    playlist_id TEXT NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks (id) ON DELETE CASCADE,
    PRIMARY KEY (playlist_id, track_id)
  );

  CREATE INDEX playlist_tracks_by_track ON playlist_tracks (track_id);
`

export const music: Migration = {
  version: 14,
  name: 'music',
  up(db) {
    db.exec(SCHEMA)
  }
}
