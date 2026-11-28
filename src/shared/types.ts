export type Language = 'en' | 'ar'

export type ThemeSetting = 'system' | 'light' | 'dark'

export type BlueprintId = 'novel' | 'blank'

export type ModuleId =
  | 'manuscript'
  | 'notes'
  | 'search'
  | 'assets'
  | 'version-history'
  | 'export'
  | 'tasks'
  | 'statistics'
  | 'dashboard'
  | 'characters'
  | 'locations'
  | 'timeline'
  | 'relationships'
  | 'scenes'
  | 'glossary'

export interface Project {
  id: string
  title: string
  blueprintId: BlueprintId
  summary: string
  language: Language
  createdAt: string
  updatedAt: string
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
  scope: 'universal' | 'fiction'
  requiredEntityTypeKeys: string[]
}

export interface AppSettings {
  language: Language
  theme: ThemeSetting
}

export type BackupResult = { ok: true; file: string } | { ok: false; error: string }

export interface BackupInfo {
  file: string
  kind: 'daily' | 'premigrate' | 'manual'
  createdAt: string
  sizeBytes: number
}
