# Writing Desk Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The Library fills a wide window as a writing desk and the whole interface reads larger.

**Architecture:** One new renderer component for the continue panel, built on the existing manuscript read. Everything else is layout in `theme/base.css` and `theme/tokens.css`.

**Tech Stack:** React, TypeScript, Vitest with jsdom, Playwright Electron.

**Spec:** `docs/superpowers/specs/2026-12-04-writing-desk.md`

## Global Constraints
- No migration, no new dependency, no comments in code.
- `en.json` and `ar.json` keep identical keys; logical CSS properties only; no inline styles.
- Every launch is headless with a temporary data folder.

## Review Focus
- A long last paragraph shows its end, not its beginning.
- When the shown novel changes, the previous chapter's lines never appear under it.
- A chapter that cannot be read leaves a working panel and no raw error.
- A short chapter still gives a writing page that fills the window and takes a click anywhere on it.
- A narrow window has no sideways scrolling in either direction of reading.

### Task 1: Continue panel
**Files:** create `src/renderer/src/screens/library/Resume.tsx`; modify `screens/LibraryScreen.tsx`, both locale files (`library.resume`); test `screens/library/Resume.test.tsx`.
**Interfaces:** `Resume({ novels }: { novels: Novel[] })`; region named by the novel title; link `library.resume` to `/project/:id/manuscript/:chapter` with state `{ write: true }`.
- [ ] Failing tests: newest novel with a chapter chosen; last two lines shown; long paragraph shows its end after an ellipsis; empty chapter shows no excerpt; no chapter shows no panel; failed read keeps the link; old lines gone after the novel changes.
- [ ] Implement; at most 220 characters of excerpt, cut at a word.
- [ ] Tests pass; commit.

### Task 2: Desk layout and larger interface
**Files:** `theme/base.css`, `theme/tokens.css`, `screens/LibraryScreen.tsx`; test `e2e/app.e2e.ts`.
- [ ] Failing e2e: at 2560 by 1360 the root size is 19 px, the side column reaches the window edge beside the shelf, covers are 2 by 3 and at most 12.5 rem wide, continue writing lands in the text, the writing page reaches the footer at the bottom of the window and a click low on it focuses the text; at 700 by 800 the side column is under the shelf and nothing scrolls sideways, also in Arabic.
- [ ] Implement as the spec's Design section states.
- [ ] Tests pass; headless screenshots; commit.

### Task 3: Review, merge, deliver
- [ ] Independent review of the branch, including the maximized start.
- [ ] Pull request into `stage/1-foundation`, `verify.ps1`, both audits, merge.
- [ ] Update the test guide, verify, audit, deliver `stage-1-foundation-2`.
