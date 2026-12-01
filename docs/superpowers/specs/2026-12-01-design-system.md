# Design system: paper and ink

Issue 51. Mockups approved by the owner on 2026-12-01.

## Tokens (`src/renderer/src/theme/tokens.css`)
| Token | Light | Dark | Use |
|-------|-------|------|-----|
| paper | #F2EFE6 | #191815 | Page background |
| sheet | #FFFDF8 | #22211D | Writing page, cards, fields |
| raised | #FAF8F2 | #1F1E1A | Side panels |
| rule | #DAD5C8 | #3A372F | Borders |
| ink | #1C2230 | #ECE6D8 | Text |
| pencil | #565964 | #B5B0A2 | Secondary text |
| faint | #6A6C76 | #A19C8F | Hints, Draft |
| accent | #2B6659 | #86C2B3 | Actions, selection, progress, Final |
| accent-soft | #DCE9E4 | #22372F | Selected rows |
| ochre | #82580C | #D9A54A | In progress |
| madder | #9C3F33 | #E3907F | Revision, errors |

Every text colour reaches 4.5:1 on the backgrounds it is used on, in both themes; a test enforces it. The older `--color-*` names point at these tokens until each screen is rebuilt.

## Type
- Interface: IBM Plex Sans with IBM Plex Sans Arabic (`--font-ui`).
- Writing: Literata with Noto Naskh Arabic (`--font-page`), 18 px at 1.8 line height.
- Scale: 13, 14 interface; 18 reading; 20, 30 headings.
- Fonts come from the Fontsource packages (SIL Open Font License, free) and are bundled; the renderer build never inlines assets, so every font is served from the app and the security policy holds.

## Layout rules
One accent; status colours only on status; borders, not shadows; 6 px corners on controls, 10 px on cards; 48 px header.
