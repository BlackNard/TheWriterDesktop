# Stage 8: music (#79, #80)

A Music button on every page opens the player. Playback continues while moving between pages.

- Files are copied into `assets/music` in the data folder and served to the page through the `twmusic` scheme with range requests. Database backups do not include the audio files.
- YouTube and SoundCloud links play in their embedded players. The security policy allows only those two frame origins; this is the only network use of the app. Offline, a message replaces the player.

Migration 014 adds `tracks`, `playlists` and `playlist_tracks`.
