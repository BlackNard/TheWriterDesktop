# Stage 14: Word-style pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chapters are written on real page sheets that fill and flow like Word, and PDF and Word exports break pages at exactly the same places.

**Architecture:** One page engine decides every break. It lays the chapter out in a hidden "mirror" element (same fonts, same CSS, true page width), measures line boxes, and plans pages with a pure function. The live editor never measures itself. It only draws page-gap widgets at the planned break addresses, so typing cannot feed back into layout. Exports reuse the same mirror in the renderer to compute breaks, then send them to the main process. PDF prints one fixed-size box per page, and Word gets explicit page breaks at those addresses.

**Tech Stack:** Electron 45, React 19, TipTap 3 / ProseMirror, TypeScript, Vitest, Playwright Electron, `node:sqlite`.

**Spec:** this document (owner request of 2026-12-11, quoted in issue). Owner's words: "so it would be like Microsoft Word, in microsoft workd when you write in a docx file and write a lot, it separates and breaks to new pages, we want to do the same to have the same feeling and functionality in our text editor, and to carry these pages in the same breaks in the exported files"

## Decisions already made (do not reopen without asking)

| Topic | Decision |
|---|---|
| Page sizes | `a4` (210 × 297 mm), the default for new and existing novels, and `letter` (215.9 × 279.4 mm). Set per novel in the novel's edit dialog. |
| Margins | 25.4 mm on all sides (Word "Normal"). Not configurable this stage. |
| Units | CSS px = mm × 96 / 25.4. Word twips = mm × 1440 / 25.4. |
| Page text | 12 pt (16 px), line height 24 px (Word "1.5 lines", exact 18 pt). |
| Paragraph style | Book style: first-line indent 24 px, no space between paragraphs. Centred and list paragraphs have no indent. This is the current PDF look. The editor today shows spaced paragraphs, so this is a visible change for the owner to judge in the guide. |
| Fonts | Static Literata 400/700 normal and italic, and Noto Naskh Arabic 400/700, for page text in the editor, PDF and Word. The page text stops using Literata Variable, because variable optical sizing changes glyph widths and would move breaks. |
| Chapter title | Printed at the top of each chapter's first page in the export. The editor shows the same read-only title block at the top of page 1. |
| Page numbers | Centred in the bottom margin. In the editor they count from 1 per chapter; in a book export they count from the first chapter page, with the cover and title page unnumbered. |
| Manual break | Ctrl+Enter inserts a `pageBreak` block, as in Word. |
| Word breaks | Explicit page-break runs at the engine's addresses, plus embedded page fonts, so Word shows the same pages on a machine without Literata. Trade-off for the owner: if they later edit the .docx in Word, the breaks stay where they were and do not reflow. |
| Markdown | No pages. Manual page breaks are dropped. The guide says so. |
| Zoom | None this stage. The sheet is shown at true size, and narrow windows scroll sideways inside the writing column. |

## Global Constraints

- No comments in code. `en.json` and `ar.json` keep identical keys. Strict CSP: no `style` attributes in markup, no React `style` props, no injected `<style>` in the app window. Runtime sizes go through `element.style.setProperty('--var', value)` on refs, as `modules/bible/useGlide.ts` does.
- Logical CSS properties only (RTL). Light and dark use the app tokens in `theme/tokens.css`. The sheet itself is `--color-surface`, and the desk behind it is `--color-background`.
- New dependency `@fontsource/literata` (static, OFL-1.1) at an exact version with the lockfile committed. Report its licence and price (free) in the PR. No other new dependencies.
- Migration 016 follows the backup-before-migration rules and gets an independent review before merge. Fixtures in `src/main/db/fixtures` are never edited.
- Agents launch the app headless only (`THEWRITER_HEADLESS=1`, temporary `THEWRITER_USER_DATA`).
- Tests first for every task. The stage ends with `verify.ps1`, both audits, one independent review of the whole stage, `docs/testing/stage-14-word-pages.md` and `deliver-build.ps1 -Name stage-14-word-pages`.
- Branch `stage/14-word-pages` from `origin/main` after stage 13 has merged. If stage 13 has not merged, branch from `origin/main` and renumber the migration to follow whatever main holds.

## Review Focus

1. **Empty paragraphs and trailing line breaks.** The mirror built with `DOMSerializer` has no `ProseMirror-trailingBreak` `<br>`, so an empty paragraph would have zero height in the mirror and one line in the editor. Every page after it would drift. Test: a chapter of 60 empty paragraphs gives the same page count in the editor view, in `PageMirror` and in the exported PDF (Task 6 and the Task 11 e2e).
2. **Decorations that change metrics.** Find highlights, overused-word marks and spell-check spans must not add padding, borders or font changes inside `.page-text`. Test: with Find showing 200 matches and Overused on, the page count and the first words of every page are unchanged (Task 7 e2e).
3. **Arabic and mixed-direction lines.** In RTL chapters, line tops from `getClientRects` are fine, but binary search over offsets must use the line's top, not left or right. Test: a 3-page Arabic chapter with English words inside gives identical page starts in the editor and PDF (Task 11 e2e).
4. **Caret and arrow keys across a page gap.** The gap widget sits inside a paragraph when a paragraph splits. Arrow-down and arrow-up from the last line of a page must land on the first line of the next page, and back. Test: e2e in Task 7 presses ArrowDown at the page's last line and asserts the selection moved to the next line's text.
5. **Very long chapters.** 100 pages must open in under 2 s, and a keystroke on page 1 must repaint gaps in under 100 ms without the caret jumping. Test: e2e in Task 7 loads a 100-page fixture and checks timings with `performance.now()` in `page.evaluate`.

---

## File structure

| File | Responsibility |
|---|---|
| `src/shared/pageSetup.ts` (new) | Page sizes, margins and typography numbers in px, mm and twips. The single source of all numbers. |
| `src/renderer/src/theme/page.css` (new) | Page text styles under `.page-text`, the sheet and gap look, and the chapter title block. Imported by the renderer and read as text (`?raw`) by the main process for PDF. |
| `src/shared/pagePlan.ts` (new) | Pure page planner over measured block boxes. |
| `src/shared/pageAddress.ts` (new) | Break addresses (path + offset), validation, and splitting `DocNode` content at addresses. |
| `src/shared/pageHtml.ts` (new) | `DocNode` → HTML identical to the editor schema's `toDOM`, used by the PDF. |
| `src/renderer/src/modules/manuscript/pages/PageMirror.ts` (new) | Hidden mirror: builds DOM with `DOMSerializer`, measures, resolves line offsets, updates incrementally. |
| `src/renderer/src/modules/manuscript/pages/pagesExtension.ts` (new) | TipTap extension: plugin state with the layout, gap widgets, title widget, Ctrl+Enter, `pageBreak` node. |
| `src/renderer/src/modules/manuscript/pages/PageCount.tsx` (new) | "Page X of Y" in the writing footer. |
| `src/renderer/src/modules/manuscript/pages/exportLayout.ts` (new) | Computes break addresses for every exported chapter before calling the export API. |
| `src/main/db/migrations/016-page-setup.ts` (new) | `projects.page_size`. |
| `src/main/export/fontEmbed.ts` (new) | WOFF 1 → TrueType conversion and Word font obfuscation. |
| Modified | `editorExtensions.ts`, `WritingSurface.tsx`, `BookView.tsx`, `ExportDialog.tsx`, `exportService.ts`, `fileChoices.ts`, `docx.ts`, `exportDoc.ts`, `novelFile.ts`, novel edit dialog, `theme/fonts.ts`, `base.css` (typewriter and writing-page rules), `ipc.ts`, preload, handlers, `en.json`, `ar.json`, `e2e/app.e2e.ts`. |

---

### Task 1: Page setup per novel

**Files:**
- Create: `src/shared/pageSetup.ts`, `src/shared/pageSetup.test.ts`, `src/main/db/migrations/016-page-setup.ts`, `016-page-setup.test.ts`
- Modify: `src/main/db/migrations/index.ts`, the projects repository and library service (where `genre`, `period`, `target_words` are read and written), `src/shared/ipc.ts`, preload, handlers, the novel edit dialog (the pencil on a novel card), `src/main/export/novelFile.ts`, `en.json`, `ar.json`

**Interfaces:**
- Produces:
  - `type PageSize = 'a4' | 'letter'`
  - `const PAGE_SIZES: readonly PageSize[]`
  - `interface PageMetrics { size: PageSize; widthPx: number; heightPx: number; marginPx: number; contentWidthPx: number; contentHeightPx: number; widthTwips: number; heightTwips: number; marginTwips: number; fontPx: 16; linePx: 24; indentPx: 24; gapPx: 32 }`
  - `function pageMetrics(size: PageSize): PageMetrics`
  - Novel details gain `pageSize: PageSize`

- [ ] **Step 1: Write the failing tests**

```ts
test('A4 metrics', () => {
  const m = pageMetrics('a4')
  expect(m.widthPx).toBeCloseTo(793.7, 1)
  expect(m.heightPx).toBeCloseTo(1122.5, 1)
  expect(m.marginPx).toBeCloseTo(96, 5)
  expect(m.contentHeightPx).toBeCloseTo(930.5, 1)
  expect([m.widthTwips, m.heightTwips, m.marginTwips]).toEqual([11906, 16838, 1440])
})
test('Letter metrics', () => {
  const m = pageMetrics('letter')
  expect([m.widthPx, m.heightPx]).toEqual([816, 1056])
  expect([m.widthTwips, m.heightTwips]).toEqual([12240, 15840])
})
```

Migration test: on a database at version 15 holding two projects, `016` adds `page_size` with `'a4'` for both, and the CHECK refuses `'a5'`. Novel file test: export then import keeps `pageSize: 'letter'`. An imported file without the field gets `'a4'`. Handler test: `pageSize` other than `a4` or `letter` is a validation error.

- [ ] **Step 2: Run them and see them fail**

Run: `npm test -- src/shared/pageSetup.test.ts src/main/db/migrations`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Round twips with `Math.round`. Keep px values unrounded. The migration is `ALTER TABLE projects ADD COLUMN page_size TEXT NOT NULL DEFAULT 'a4' CHECK (page_size IN ('a4','letter'))`. The dialog adds a "Page size" select with "A4" and "Letter".

- [ ] **Step 4: Run the tests and see them pass**

- [ ] **Step 5: Commit**

`git commit -m "feat: page size per novel (#N)"`

### Task 2: Page typography and fonts

**Files:**
- Create: `src/renderer/src/theme/page.css`, `src/renderer/src/theme/page.node.test.ts`
- Modify: `package.json` / lockfile (add `@fontsource/literata`), `src/renderer/src/theme/fonts.ts`, `src/main/export/fileChoices.ts` (`FACES`), `src/renderer/src/theme/base.css` (`.writing-page` and `.ProseMirror` rules that set font, size or line height for the chapter editor)

**Interfaces:**
- Produces:
  - The class `.page-text`, the font family name `'Page'` (Literata static, then Noto Naskh Arabic), and these rules inside `.page-text`:
    - `font: 16px/24px 'Page'`
    - `p { margin: 0; text-indent: 24px }`
    - `[data-align='center'] p, p[data-align='center'], li p { text-indent: 0 }`
    - `h1 { font-size: 24px; line-height: 32px; margin: 0 0 24px }`, `h2 { 20px / 28px; margin: 0 0 16px }`, `h3 { 18px / 24px; margin: 0 0 12px }`
    - `ul, ol, blockquote, pre { margin: 0 0 12px }`
    - `hr { margin: 0 0 24px }`
    - every block `margin-block-start: 0`
  - `.page-chapter-title { font: 700 24px/32px 'Page'; text-align: center; margin: 0 0 48px }`
  - `printFonts()` returns `@font-face` rules for family `'Page'` (Literata 400, 700, 400 italic, 700 italic, and Noto Naskh Arabic 400, 700 with Arabic `unicode-range`)

- [ ] **Step 1: Write the failing test**

`page.node.test.ts` reads `page.css` as text and asserts:
- it has no `margin-block-start` or `margin-top` value other than `0` inside `.page-text`
- it contains the exact `font: 16px/24px` line
- it contains no colour literals

`fileChoices` test: `printFonts(fixtureDir)` contains `font-family: 'Page'` six times.

- [ ] **Step 2: Run and see it fail**

- [ ] **Step 3: Implement**

Point the chapter editor's text at `.page-text`. Remove font-size and line-height rules for the chapter editor from `base.css`, but leave the notes editor, snapshots and free writing as they are.

- [ ] **Step 4: Run and pass**

- [ ] **Step 5: Commit**

`git commit -m "feat: shared page typography with static page fonts (#N)"`

### Task 3: Manual page break node

**Files:**
- Create: `src/renderer/src/modules/manuscript/pages/pageBreakNode.ts` and its test
- Modify: `editorExtensions.ts`, and every list of allowed `DocNode` types. To find them, search for `'horizontalRule'` in `src/shared` and `src/main`: text counting, search snippets, outline, readability, saved-body validation, novel file import, vault markdown. Also `exportDoc.ts` (`chapterToMarkdown` drops it) and `pastedHtml.ts`.

**Interfaces:**
- Produces: node `pageBreak` (group `block`, atom, not selectable by text). It renders `<div class="page-break" data-page-break="" contenteditable="false"></div>` and parses `div[data-page-break]`. The editor command is `setPageBreak()`, bound to `Mod-Enter`. `DocNode` JSON is `{ "type": "pageBreak" }`.

- [ ] **Step 1: Write the failing tests**
  - Pressing Mod-Enter in the middle of a paragraph splits the paragraph, putting the text after the caret in a new paragraph, with a `pageBreak` between them.
  - Undo restores the original paragraph.
  - `plainText` ignores the break, so the word count is unchanged.
  - Saved-body validation accepts it.
  - Markdown export of a chapter with a break has no extra line.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement** the node and command. Add `pageBreak` to each allowed-type list found by the search.
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: manual page break with Ctrl+Enter (#N)"`

### Task 4: Pure page planner

**Files:**
- Create: `src/shared/pagePlan.ts`, `src/shared/pagePlan.test.ts`

**Interfaces:**
- Produces:

```ts
export interface LineBox { top: number; bottom: number }
export interface BlockBox {
  kind: 'text' | 'heading' | 'rule' | 'pageBreak' | 'title'
  path: number[]
  top: number
  bottom: number
  marginEnd: number
  lines: LineBox[]
}
export interface PageStart { block: number; line: number; origin: number }
export interface PagePlan { starts: PageStart[]; fills: number[] }
export function planPages(blocks: BlockBox[], contentHeight: number): PagePlan
```

Coordinates are px from the top of the mirror root, in one continuous column. `starts[0]` is always `{ block: 0, line: 0, origin: blocks[0]?.top ?? 0 }`. `fills[k]` is the empty space left at the bottom of page k, which is `origin(k) + contentHeight - origin(k + 1)`. For the last page it is `origin + contentHeight - (lastBottom)`.

Rules, in order:
1. A page holds content while `lineBottom - origin <= contentHeight`. Trailing `marginEnd` is not counted.
2. A `pageBreak` block ends the page. The next page starts at the next block.
3. A paragraph is split between lines. At least 2 lines stay at the bottom and 2 move to the top (widow and orphan). If that is impossible, the whole paragraph moves to the next page, unless it starts the page already.
4. A heading never ends a page: if a heading would be the last block on a page, it moves to the next page with what follows.
5. A single line or rule taller than the page starts its own page and is allowed to overflow (no infinite loop).
6. A page that starts at line 0 of a block has `origin = block.top`. A page that starts mid-block has `origin = lines[line].top`.

- [ ] **Step 1: Write the failing tests** (all with `contentHeight = 240`, lines 24 px tall)
  - An empty array gives `{ starts: [{block:0,line:0,origin:0}], fills: [240] }`.
  - 10 one-line paragraphs, 24 px each, are exactly one page with `fills: [0]`. 11 paragraphs make two pages, and page 2 starts at block 10.
  - One paragraph of 15 lines gives starts `[{0,0}, {0,10}]`.
  - One paragraph of 11 lines: the widow rule moves line 9 too, giving `starts[1] = {block:0, line:9}`.
  - A heading falling at line 10 of page 1 moves to page 2.
  - `pageBreak` after block 2 makes page 2 start at block 3, with `fills[0] = 240 - 72`.
  - A 300 px rule gets its own page and the planner terminates.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**: a single forward pass. No DOM access.
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: pure page planner (#N)"`

### Task 5: Break addresses and splitting

**Files:**
- Create: `src/shared/pageAddress.ts`, `src/shared/pageAddress.test.ts`, `src/shared/pageHtml.ts`, `src/shared/pageHtml.test.ts`

**Interfaces:**
- Produces:

```ts
export interface BreakAddress { path: number[]; offset: number }
export function isValidAddress(body: DocNode, address: BreakAddress): boolean
export function validBreaks(body: DocNode | null, value: unknown): BreakAddress[]
export function splitPages(body: DocNode | null, breaks: BreakAddress[]): DocNode[][]
export function pageHtml(nodes: DocNode[]): string
```

- `path` indexes `content` arrays from the chapter body down to a textblock, or to a top-level block when `offset` is `-1` (the page starts at that block).
- `offset` counts like ProseMirror positions inside the textblock: one per UTF-16 unit of text and one per `hardBreak`.
- `validBreaks` throws `ValidationError('Unknown page break')` unless the value is an array of up to 10 000 addresses, each valid and strictly increasing in document order.
- `splitPages` returns one array of top-level blocks per page. A textblock split at an offset becomes two copies with `attrs.split = 'head'` and `attrs.split = 'tail'`. Lists and blockquotes containing the split are cloned around it.
- `pageHtml` produces the same markup the TipTap schema's `toDOM` produces: `p`, `h1`–`h3` with `data-align`, `ul`/`ol`/`li`, `blockquote`, `pre><code`, `hr`, `br`, `strong`, `em`, `u`, `s`, `code`, `div.page-break`. `split` adds the class `split-head` or `split-tail`.

- [ ] **Step 1: Write the failing tests**
  - Splitting "Hello world" at offset 6 gives pages `[[p "Hello " head], [p "world" tail]]`.
  - A split inside the second `li` of a list keeps the list on both pages.
  - A `hardBreak` counts as one in offsets.
  - Breaks out of order, past the end, or with a bad path throw.
  - Renderer test in jsdom: `DOMSerializer.fromSchema(getSchema(editorExtensions(() => '')))` serialising a fixture with every node and mark gives the same `innerHTML` as `pageHtml(fixture.content)`.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: page break addresses and page slicing (#N)"`

### Task 6: Page mirror (measurement)

**Files:**
- Create: `src/renderer/src/modules/manuscript/pages/PageMirror.ts`, `PageMirror.test.ts`

**Interfaces:**
- Consumes: `planPages`, `pageMetrics`, `BreakAddress`
- Produces:

```ts
export interface PageLayout {
  count: number
  breaks: { address: BreakAddress; pos: number; fill: number }[]
  lastFill: number
}
export class PageMirror {
  constructor(schema: Schema, metrics: PageMetrics, direction: Direction, title: string)
  layout(doc: ProseMirrorNode): Promise<PageLayout>
  destroy(): void
}
```

- The mirror is a `div.page-text.page-mirror` appended to `document.body`, `position: fixed`, off screen, `visibility: hidden`, `contain: layout`. Its width is set through `--page-content-width`. It has `dir` set, and the `.page-chapter-title` element first.
- `layout` awaits `document.fonts.load` for the `'Page'` faces once.
- It reuses the DOM of each top-level node that is identical (`===`) to the last call's node at the same index, and rebuilds only changed ones with `DOMSerializer`.
- It appends `<br>` to every empty textblock, as ProseMirror does.
- It measures `BlockBox` values with `getBoundingClientRect` and `Range.getClientRects` (lines grouped by top, within 1 px).
- It calls `planPages` and resolves each mid-block start line to an offset by binary search over `Range` positions, comparing rect tops.
- `pos` is the ProseMirror position of the address in `doc`.

- [ ] **Step 1: Write the failing test.** Vitest with jsdom cannot lay out, so the unit test covers only:
  - DOM reuse (the same element instance after a change to another block)
  - empty-block `<br>` insertion
  - address-to-position conversion

  Layout behaviour is proved in the Task 7 and Task 11 e2e tests.
- [ ] **Step 2: Run and see it fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: page mirror measures chapter pages (#N)"`

### Task 7: Page view in the chapter editor

**Files:**
- Create: `src/renderer/src/modules/manuscript/pages/pagesExtension.ts`, `PageCount.tsx` and tests
- Modify: `editorExtensions.ts` (an `editorExtensions(placeholder, onLimit, pages?: PagesOptions)` overload: the chapter editor and book view pass it, the notes and free-writing editors do not), `useTextEditor.ts`, `WritingSurface.tsx`, `BookView.tsx`, `base.css` and `page.css` (sheet, gap, footer number, typewriter mode), `en.json`, `ar.json`, `e2e/app.e2e.ts`

**Interfaces:**
- Consumes: `PageMirror`, `pageMetrics`, the novel's `pageSize`
- Produces:
  - `interface PagesOptions { metrics: PageMetrics; direction: Direction; title: string; onLayout(layout: PageLayout): void }`
  - Plugin key `pagesKey`. Its state is `{ layout: PageLayout; decorations: DecorationSet }`.
  - Gap widget: `span.page-gap` (display block, `contenteditable=false`, `side: -1`, `ignoreSelection: true`) at each break `pos`. It shows the page number of the page above and sets `--page-fill` from `fill`.
  - Title widget: `div.page-chapter-title` at position 0.
  - Last-page filler: sets `--page-last-fill` on the editor element.
  - `PageCount` renders `t('pages.position', { page, count })` ("Page {{page}} of {{count}}").

Behaviour:
- Layout runs after each doc-changing transaction, at most once per animation frame.
- Until the new layout arrives, the decorations are mapped through each transaction, so nothing flickers.
- The sheet's width is `widthPx`, and its padding is `marginPx` (set via CSS variables from `pageMetrics`).
- The gap height is `calc(var(--page-fill) + margin + gap + margin)`. Its middle band is the desk background, with soft shadows, so the result looks like separate sheets.
- Typewriter mode moves its 45vh padding from `.ProseMirror` to the scroll container around the sheet.

- [ ] **Step 1: Write the failing e2e steps** in a new `test('writes on Word-style pages', ...)`:
  - Pasting 40 paragraphs of fixture text makes "Page 1 of 2" appear. Typing on page 1 pushes text onto page 2, and the first words of page 2 change.
  - Deleting a paragraph pulls text back: "Page 1 of 1".
  - Ctrl+Enter in the middle of a paragraph starts page 2 with the text after the caret.
  - ArrowDown on page 1's last line puts the caret on page 2's first line (Review Focus 4).
  - With Find open on a common word and Overused on, the page count and page-2 first words are unchanged (Review Focus 2).
  - A 100-page fixture chapter opens with its count in under 2 s, and one typed character re-lays out in under 100 ms (Review Focus 5).
  - In an Arabic RTL chapter the gap and number mirror.
  - Screenshots `pages-light`, `pages-dark` and `pages-arabic` are captured. Look at them yourself.

  Unit tests: `PageCount` shows the page of the selection head; the extension maps decorations through a transaction before the layout resolves.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass** (`npm test` and the new e2e test only)
- [ ] **Step 5: Commit**

`git commit -m "feat: chapters flow across Word-style pages (#N)"`

### Task 8: Export computes the same breaks

**Files:**
- Create: `src/renderer/src/modules/manuscript/pages/exportLayout.ts` and its test
- Modify: `ExportDialog.tsx`, `src/shared/ipc.ts` (the export request gains `pages`), preload, handlers, `exportService.ts`

**Interfaces:**
- Produces:
  - `function exportLayout(projectId: string, chapterId: string | null): Promise<Record<string, BreakAddress[]>>`. For every chapter that will be exported, it loads the body, builds a `PageMirror` with the novel's page size, that chapter's direction and its title, and returns the addresses.
  - Export request: `{ format, chapterId, pages: Record<string, BreakAddress[]> }`. Main validates each list with `validBreaks` against the stored body. A PDF or Word request without `pages` for every exported chapter is a validation error. Markdown ignores `pages`.
  - `ExportService.book` returns `{ saved: boolean; pages: number }`, the total page count written (0 for Markdown or when cancelled).
- [ ] **Step 1: Write the failing tests**
  - Handler test: a missing or invalid `pages` value is refused with the validation error code.
  - Service test: valid pages reach the PDF and Word writers unchanged.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: exports use the editor's page breaks (#N)"`

### Task 9: PDF pages

**Files:**
- Modify: `src/shared/exportDoc.ts` (`bookToHtml(book, fonts, pageCss, metrics, pages)`), `src/main/export/fileChoices.ts` (`printPdf(html, size)`), `exportService.ts` and tests

**Interfaces:**
- Consumes: `splitPages`, `pageHtml`, `pageMetrics`, and `page.css` imported with `?raw`
- Produces:
  - Each page is `<section class="page"><div class="page-body page-text" dir>…</div><div class="page-number">n</div></section>`, with the page size in mm and the margin from `pageMetrics`.
  - The cover and title page are pages without numbers.
  - The chapter's first page starts with `.page-chapter-title`.
  - `split-head` gets `text-align-last: justify` when its alignment is justify. `split-tail` gets `text-indent: 0`.
  - `printPdf` uses `pageSize: 'A4' | 'Letter'`, margins 0 and `preferCSSPageSize: true`, with `@page { size: A4 | letter; margin: 0 }`.
- [ ] **Step 1: Write the failing tests**
  - `bookToHtml` with 2 chapters of 3 and 2 pages, plus a title page and no cover, has 6 `section.page` elements and page numbers 1–5.
  - The split paragraph's text appears exactly once, across both pages.
  - Service test: the PDF buffer from a fake `printPdf` is passed through unchanged, and `pages` is 6.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: PDF prints the editor's pages (#N)"`

### Task 10: Word pages and embedded fonts

**Files:**
- Create: `src/main/export/fontEmbed.ts`, `fontEmbed.test.ts`
- Modify: `src/main/export/docx.ts`, `docx.test.ts`

**Interfaces:**
- Produces:
  - `function woffToSfnt(woff: Buffer): Buffer`. It implements WOFF 1.0 (§5): inflate each table with `zlib.inflateSync` when `compLength < origLength`, rebuild the SFNT header and the table directory, and 4-byte align each table.
  - `function obfuscateFont(ttf: Buffer, key: string): Buffer`. It implements ECMA-376 Part 1 §17.8.1: XOR the first 32 bytes with the GUID bytes in the specified order.
  - `bookToDocx(book, metrics, pages, fonts: EmbeddedFont[])` where `interface EmbeddedFont { family: 'Literata' | 'Noto Naskh Arabic'; style: 'regular' | 'bold' | 'italic' | 'boldItalic'; data: Buffer }`

Word output:
- `sectPr` uses the twips from `pageMetrics`.
- `docDefaults` sets `rFonts ascii/hAnsi = Literata` and `cs = Noto Naskh Arabic`, size 24 half-points, and `spacing line=360 lineRule="exact"` (24 px = 18 pt = 360 twips).
- Normal paragraphs get `w:ind w:firstLine="360"` and `widowControl val=0`.
- Headings use the `page.css` sizes and spacing in twips.
- Every break address becomes `<w:r><w:br w:type="page"/></w:r>` at that offset inside the paragraph, or as its own paragraph before the block when `offset` is `-1`.
- `pageBreak` nodes write the same run.
- `word/fontTable.xml` declares the fonts with `w:embedRegular`, `w:embedBold`, `w:embedItalic` and `w:embedBoldItalic`, with obfuscation keys. `word/fonts/*.odttf`, the relationships and content types (`application/vnd.openxmlformats-officedocument.obfuscatedFont`) are added.
- `settings.xml` has `<w:embedTrueTypeFonts/>`.
- The fonts come from the `.woff` files of the `latin` subset of `@fontsource/literata` (400/700, normal/italic) and the `arabic` subset of `@fontsource/noto-naskh-arabic` (400/700). `fileChoices.ts` finds and reads them, as it does for print fonts.

- [ ] **Step 1: Write the failing tests**
  - `woffToSfnt` on the fixture `.woff` gives a buffer starting with `0x00010000`, with the same table count, and each table's checksum matches.
  - `obfuscateFont` applied twice returns the original.
  - The docx for a 2-page chapter has exactly one `w:type="page"` run, at the right character, and `pgSz w:w="11906"`.
  - The package lists six `.odttf` parts and `embedTrueTypeFonts`.
  - A `pageBreak` node writes one page run.
- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

`git commit -m "feat: Word files keep the editor's pages and fonts (#N)"`

### Task 11: Prove the match end to end, then hand over

**Files:**
- Modify: `e2e/app.e2e.ts`. Create `docs/testing/stage-14-word-pages.md` and copy this plan to `docs/superpowers/plans/2026-12-11-stage-14-word-pages.md`.

- [ ] **Step 1: Write the failing e2e test** `test('exports keep the editor pages', ...)`:
  - Make a 3-chapter novel: one English, one Arabic with English words, and one with 60 empty paragraphs and a Ctrl+Enter break.
  - Record each chapter's "Page X of Y" count and the first 5 words of every page from the gap widgets.
  - Export the book to PDF. Assert the returned `pages` equals 1 (title page) plus the sum of the counts. Assert the PDF file's count of `/Type /Page` objects (excluding `/Pages`) equals the same number.
  - Export to Word. Unzip `word/document.xml` and assert that the text after each `w:type="page"` run starts with the recorded first words.
  - Switch the novel to Letter and assert the counts change and the exports follow.
- [ ] **Step 2: Run and see it fail**, then fix whatever differs.
- [ ] **Step 3: Write the test guide** (8 steps or fewer, exact app labels):
  - Typing flows onto page 2.
  - Deleting pulls text back.
  - Ctrl+Enter starts a new page.
  - Page size A4/Letter in the novel dialog.
  - Export to PDF and Word, then compare pages with the editor: open the Word file in Word.
  - Arabic and dark mode.
  - The new paragraph style (indent, no gaps). Ask the owner to judge it.
  - Say what is not covered: Word reflows if the file is edited, Markdown has no pages, there is no zoom.
- [ ] **Step 4: Run** `pwsh -NoProfile -File ./scripts/verify.ps1`, `audit-source.ps1`, `audit-commit-emails.ps1 -Range 'origin/main..HEAD'`. All exit 0.
- [ ] **Step 5: Get an independent review** of the whole stage, covering the migration and exports. Fix the findings and run the gate again.
- [ ] **Step 6: Deliver.** Run `pwsh -NoProfile -File ./scripts/deliver-build.ps1 -Name stage-14-word-pages -TestGuide docs/testing/stage-14-word-pages.md`, open the PR into `main` with `Closes #N`, and report the build path to the coordinator.
