import type { BreakAddress } from './pageAddress'
import type { PageSize } from './pageSetup'

export type Language = 'en' | 'ar'

export type ThemeSetting = 'system' | 'light' | 'dark'

export type BlueprintId = 'novel' | 'blank'

export type ModuleId = 'manuscript' | 'bible' | 'plot' | 'ideas' | 'goals' | 'notebook'

export interface Project {
  id: string
  title: string
  blueprintId: BlueprintId
  summary: string
  language: Language
  createdAt: string
  updatedAt: string
}

export interface NovelDetails {
  genre: string
  period: string
  targetWords: number
  deadline: string
  pageSize: PageSize
}

export interface Novel extends Project, NovelDetails {
  words: number
  chapters: number
  continueAt: { id: string; title: string; number: number } | null
  cover: string | null
}

export type NovelPatch = Partial<NovelDetails & { title: string; summary: string }>

export interface Writer {
  name: string
  dailyGoal: number
}

export interface LibraryOverview {
  today: string
  wordsToday: number
  streak: number
  best: number
  writer: Writer
  novels: Novel[]
}

export interface ModuleEntry {
  moduleId: ModuleId
  groupId: string | null
  hidden: boolean
  label: string | null
}

export interface LayoutGroup {
  id: string
  label: string
}

export interface WorkspaceLayout {
  version: 1
  groups: LayoutGroup[]
  modules: ModuleEntry[]
}

export interface LayoutTemplate {
  id: string
  name: string
  builtIn: boolean
  layout: WorkspaceLayout
}

export interface FieldDef {
  key: string
  type: 'text' | 'longtext' | 'date' | 'select'
  labelKey: string
  options?: string[]
}

export interface EntityTypeDef {
  key: string
  labelKey: string
  icon: string
  parentKey: string | null
  fields: FieldDef[]
}

export interface Blueprint {
  id: BlueprintId
  labelKey: string
  descriptionKey: string
  icon: string
  entityTypeKeys: string[]
  layout: WorkspaceLayout
}

export interface ModuleManifest {
  id: ModuleId
  titleKey: string
  icon: string
  requiredEntityTypeKeys: string[]
}

export interface AppSettings {
  language: Language
  theme: ThemeSetting
}

export type BackupResult = { ok: true; file: string } | { ok: false; error: string }

export interface BackupInfo {
  file: string
  kind: 'daily' | 'premigrate' | 'manual' | 'preupdate'
  createdAt: string
  sizeBytes: number
}

export interface DocMark {
  type: string
  attrs?: Record<string, unknown>
}

export interface DocNode {
  type: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
  marks?: DocMark[]
  text?: string
}

export type Direction = 'ltr' | 'rtl'

export type ItemKind = 'manuscript' | 'note' | 'entity'

export type ManuscriptType = 'chapter' | 'scene' | 'scenegroup' | 'event' | 'freewrite'

export type ManuscriptStatus = 'draft' | 'in_progress' | 'revision' | 'final'

export type SceneReadiness = 'idea' | 'ready' | 'written'

export type SceneColour = 'none' | 'red' | 'amber' | 'green' | 'blue' | 'violet'

export interface ManuscriptFields {
  status: ManuscriptStatus
  synopsis: string
  purpose: string
  emotionalGoal: string
  heading: string
  characters: string
  place: string
  time: string
  goal: string
  conflict: string
  outcome: string
  readiness: SceneReadiness
  colour: SceneColour
  boardX: number | null
  boardY: number | null
}

export interface ManuscriptItem extends ManuscriptFields {
  id: string
  projectId: string
  typeKey: ManuscriptType
  parentId: string | null
  position: number
  title: string
  direction: Direction
  wordCount: number
  createdAt: string
  updatedAt: string
}

export interface ManuscriptDocument extends ManuscriptItem {
  body: DocNode | null
}

export type ManuscriptPatch = Partial<ManuscriptFields & { title: string; direction: Direction }>

export interface NewManuscriptItem {
  typeKey: ManuscriptType
  parentId: string | null
  title: string
}

export interface WritingToday {
  wordsToday: number
  dailyGoal: number
}

export interface SavedBody {
  wordCount: number
  updatedAt: string
  gained: number
  wordsToday: number
  sprintWords: number | null
}

export interface SprintPlan {
  minutes: number
  targetWords: number
}

export interface Sprint {
  id: string
  projectId: string
  startedAt: string
  seconds: number
  targetWords: number
  words: number
  endedAt: string | null
}

export type SnapshotKind = 'manual' | 'restore'

export interface Snapshot {
  id: string
  itemId: string
  kind: SnapshotKind
  name: string
  wordCount: number
  createdAt: string
}

export interface SnapshotDocument extends Snapshot {
  body: DocNode
}

export interface Restored {
  body: DocNode
  saved: SavedBody
  backup: Snapshot
}

export type LinkKind = 'mention' | 'relation'

export interface Task {
  id: string
  projectId: string
  text: string
  done: boolean
  createdAt: string
  updatedAt: string
}

export type TaskPatch = Partial<Pick<Task, 'text' | 'done'>>

export interface SearchMatch {
  occurrence: number
  before: string
  match: string
  after: string
}

export interface ChapterMatches {
  chapterId: string
  number: number
  title: string
  inTitle: boolean
  matches: SearchMatch[]
  count: number
}

export interface ItemLink {
  sourceId: string
  targetId: string
  kind: LinkKind
  label: string
}

export interface Idea {
  id: string
  projectId: string | null
  text: string
  createdAt: string
  updatedAt: string
}

export type BibleType = 'character' | 'location' | 'term'

export interface BibleEntry {
  id: string
  projectId: string
  typeKey: BibleType
  parentId: string | null
  position: number
  title: string
  tags: string[]
  updatedAt: string
}

export interface NewBibleEntry {
  typeKey: BibleType
  parentId: string | null
  title: string
}

export interface BibleProfile extends BibleEntry {
  direction: Direction
  fields: Record<string, string>
  answers: Record<string, string>
}

export interface BibleProfilePatch {
  direction?: Direction
  fields?: Record<string, string>
  answers?: Record<string, string>
}

export interface ProfileImage {
  id: string
  itemId: string
  caption: string
  url: string
  position: number
}

export type NoteType = 'note' | 'folder'

export interface NoteEntry {
  id: string
  ownerId: string
  folderId: string | null
  typeKey: NoteType
  position: number
  title: string
  wordCount: number
  tags: string[]
  updatedAt: string
  filedUnder: string[]
}

export interface NotesGraph {
  nodes: { id: string; title: string; kind: BibleType | 'note' }[]
  edges: { source: string; target: string; filed: boolean }[]
}

export interface NoteDocument extends NoteEntry {
  body: DocNode | null
}

export interface SavedNote {
  wordCount: number
  updatedAt: string
}

export interface NewNote {
  typeKey: NoteType
  folderId: string | null
  title: string
  body?: DocNode
}

export interface LinkTarget {
  id: string
  title: string
  typeKey: BibleType | 'note'
  ownerId: string
  ownerTitle: string
}

export interface Appearance {
  id: string
  title: string
  typeKey: string
  position: number
}

export interface BibleGraph {
  relations: ItemLink[]
  mentions: ItemLink[]
}

export interface Backlink {
  noteId: string
  noteTitle: string
  ownerId: string
  ownerTitle: string
}

export interface WritingHistory {
  year: number
  days: { day: string; words: number }[]
}

export interface EditedChapter {
  chapterId: string
  projectId: string
  novel: string
  title: string
}

export type ExportFormat = 'pdf' | 'docx' | 'markdown'

export interface ExportRequest {
  format: ExportFormat
  chapterId: string | null
  pages?: Record<string, BreakAddress[]>
}
