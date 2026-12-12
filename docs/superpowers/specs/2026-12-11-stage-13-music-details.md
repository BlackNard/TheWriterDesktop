# Stage 13: music details and editor prompts (#135)

- Migration 015 adds `artist` and `duration` to `tracks` and `position` to `playlist_tracks` (numbered by the order tracks were added). A backup is taken before it runs, as for every migration.
- Duration is written once, when the audio element reports its metadata. Title and artist are editable.
- Playlists can be renamed. Tracks inside a playlist are reordered by drag, by the move buttons or with Alt and the arrow keys; the order is stored per playlist.
- A pasted YouTube or SoundCloud link gets editable Title and Artist fields. Offline, the title is the site name.

## Network exception: title lookup

This is the only network use besides the embedded players. The main process asks exactly one of `https://www.youtube.com/oembed` or `https://soundcloud.com/oembed`, only for a link already accepted as a YouTube or SoundCloud link, only when the link is pasted or the field is left, once per link. It sends that link and nothing else: no cookies, no referrer, no redirects, a 5 second timeout, and a reply over 64 KB is dropped. Only the title and author name are read. Any failure gives no result and the site name is used.

The security line in `CLAUDE.md` ("no network traffic except the music players for saved links") should be widened to name this lookup when the owner approves the merge.

## Editor panel

The "Prompts" choice and its strings and data were removed from the chapter editor panel.
