# TheWriter Desktop: product rebuild

Date: 2026-12-01. Approved by the owner. Supersedes `2026-11-24-thewriter-desktop-design.md` for product shape, pages and look; its architecture, data safety and testing sections still apply.

## Why
The first design followed a "modular workspace" vision that did not match the web app the owner uses. Copying the web app page for page would copy its inefficiencies too. This design keeps what works, cuts what is slow, and adds tools for writing and creative thinking. Nothing may cost the developer money: no paid cloud, storage or AI services. Free internet use where a feature needs it (music links) is allowed.

## Decisions
- Keep the desktop engine: database, safe upgrades, backups, close protection, autosave, editor engine, find and replace, typewriter mode, focus mode, paste cleaning, Customize and Templates.
- Redesign every screen with a new visual design.
- Cut or rework from the web app: separate timeline and scene pages (now one Scenario page with two views), worlds above locations, profiles split into separate tabs and pages, chapter paging and manual numbers.
- Add: idea board with quick capture, story structure planner, writing sprints and goals, creative prompts and questionnaires.
- Shaped for a writer who mixes planning and drafting.
- Export: PDF (chapter and book), Word, Markdown, novel backup file.
- Music: local files and saved YouTube and SoundCloud links.
- Navigation: the web app's slide-out menu, over fewer pages.

## Pages
| Page | Replaces | Contents |
|------|----------|----------|
| Library | Main page, profile totals | Greeting, streak, words today, goal bar, novel cards (cover, genre, target progress), Continue writing, New novel, quick capture |
| Manuscript | Novel page | One continuous chapter list (no paging), always reorderable by drag or keyboard, numbers from order; no parts; writing happens in whole chapters; planning is not done here (decided 2026-12-04); status, synopsis, word counts; list and corkboard; free mode (whole-book view and a free writing page that can become a chapter); manuscript search and to-do panel |
| Editor | Chapter editor | Snapshots, readability, overused words, find, typewriter, focus, per-chapter direction, page sheet; side panel for story bible, glossary, ideas and prompts; sprint timer |
| Story bible | Characters, character, world, locations, location, glossary, relationship map | Characters, places (optional regions) and terms listed beside one profile. A profile is one scrolling page: overview fields, questionnaire, notes (#tags, [[links]]), connections (appears in, relationships, backlinks), images. Relationship map and notes graph are views here |
| Scenario | Timeline, scenes | A planning sheet used before writing, linked to nothing else. Events: cards with title, bullet points and colour, as a numbered sequence or on a free board. Scenes: one sequence of scene cards, optionally grouped under chapter labels. Stage 4 adds the structure planner (three acts, hero's journey, Save the Cat, custom) and plot threads to this page |
| Ideas | new | Free canvas of idea cards: drag, group, connect; turn a card into a chapter, scene card, character, place or note; prompt deck and what-if questions |
| Writing and settings | Profile | Daily goal, per-novel deadline, sprint history, streak, heatmap, chapters per day; name, photo, language, theme, backups, music library |

Frame on every page: compact header (menu, title, save state, command palette, shortcuts, language, theme, music, search), slide-out menu per novel arranged by Customize and Templates, breadcrumb, toasts, confirm dialogs, shortcuts dialog. Quick capture (`Ctrl+Shift+I`) works from any page.

## Cut from the web app
Sign-in and accounts, chapter paging, separate reorder mode, manual chapter and scene numbers, worlds above locations, separate gallery and notes pages, menus that differ from page to page, arc notes kept in browser storage, plain-text location notes.

## Look: paper and ink
- Warm off-white page, white writing sheet, deep ink text, one muted accent, status colours used sparingly; a matching warm dark mode. Colours are tokens, contrast-checked in both modes.
- A readable serif for writing, a clean sans for the interface, a matching Arabic face for each; fonts ship with the app under free licences.
- Efficient means fewer clicks (inline editing, details beside lists), denser screens (compact chrome, tight rows), keyboard first (command palette `Ctrl+K`, shortcuts for common actions) and calm reading (clear hierarchy, few colours).
- Stage 1 starts with a design system and clickable mockups of Library, Manuscript, Editor and Story bible in light, dark, English and Arabic, approved by the owner before the build.

## Data
The item, link, tag and search tables of migration 002 hold chapters, scenes, characters, places, regions, terms, notes, ideas, beats and threads. Migration 003 adds novel fields (genre, period, target, deadline, cover), assets (images, audio), snapshots, writing days, sprints, tasks, board positions, structure templates, tracks and playlists. Existing projects become novels. Migration 003 (chapters, decided 2026-12-02) removes parts and joins scene text into its chapter, so later novel fields arrive in a following migration; a backup is taken first.

## Stages and issues
1. **Foundation**: design system and mockups; app frame with menu, Customize and Templates; command palette and shortcuts; novels and Library (migration 003 core); settings basics; quick capture.
2. **Manuscript and editor**: manuscript page; editor redesign with word tracking; snapshots; readability and overused words; to-do and manuscript search; sprint timer.
3. **Story bible**: story bible page; profiles; notes with links and tags; connections, relationship map and graph; editor side panel.
4. **Scenario**: structure planner; plot threads (events and scenes cards arrived in stage 1).
5. **Ideas and prompts**: idea board; turning cards into items; prompts and questionnaires.
6. **Writing goals**: goals and deadlines; statistics and heatmap.
7. **Export**: PDF; Word and Markdown; novel backup file.
8. **Music**: music library and player; YouTube and SoundCloud links.
9. **Release readiness**: packaging, icon and hardening; startup recovery and logging; accessibility follow-ups; manual acceptance.

## How the work runs
- One GitHub milestone per stage, holding its issues.
- Each issue is proven by automated tests written first (unit, component, headless end-to-end) and merges into the stage branch after `verify.ps1` and both audits pass.
- When a stage's issues are merged: a whole-stage review, then one build with a short checklist. The owner tests once per stage; fixes go into the same stage; the stage merges into `main` only after the owner's pass.

## Reference
Web app study: `../../../../docs/superpowers/specs/2026-11-30-web-parity-study-and-plan.md` and screenshots in `web-reference/` beside it (outside this repository).
