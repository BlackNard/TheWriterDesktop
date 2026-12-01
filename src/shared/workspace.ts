import { DEFAULT_MODULE_IDS, getModule, MODULES } from './modules'
import type { LayoutGroup, ModuleEntry, ModuleId, ModuleManifest, WorkspaceLayout } from './types'
import { isRecord, ValidationError } from './validation'

function newEntry(moduleId: ModuleId): ModuleEntry {
  return { moduleId, groupId: null, hidden: false, label: null }
}

function updateEntry(
  layout: WorkspaceLayout,
  id: ModuleId,
  patch: Partial<ModuleEntry>
): WorkspaceLayout {
  const next = structuredClone(layout)
  next.modules = next.modules.map((entry) =>
    entry.moduleId === id ? { ...entry, ...patch } : entry
  )
  return next
}

export function createLayout(moduleIds: readonly ModuleId[]): WorkspaceLayout {
  return { version: 1, groups: [], modules: moduleIds.map(newEntry) }
}

export function addModule(layout: WorkspaceLayout, id: ModuleId): WorkspaceLayout {
  getModule(id)
  const next = structuredClone(layout)
  if (!next.modules.some((entry) => entry.moduleId === id)) next.modules.push(newEntry(id))
  return next
}

export function removeModule(layout: WorkspaceLayout, id: ModuleId): WorkspaceLayout {
  const next = structuredClone(layout)
  next.modules = next.modules.filter((entry) => entry.moduleId !== id)
  return next
}

export function moveModule(
  layout: WorkspaceLayout,
  id: ModuleId,
  toIndex: number
): WorkspaceLayout {
  const next = structuredClone(layout)
  const from = next.modules.findIndex((entry) => entry.moduleId === id)
  if (from === -1) return next
  const [moved] = next.modules.splice(from, 1)
  next.modules.splice(Math.max(0, Math.min(toIndex, next.modules.length)), 0, moved)
  return next
}

export function setHidden(
  layout: WorkspaceLayout,
  id: ModuleId,
  hidden: boolean
): WorkspaceLayout {
  return updateEntry(layout, id, { hidden })
}

export function renameModule(
  layout: WorkspaceLayout,
  id: ModuleId,
  label: string | null
): WorkspaceLayout {
  return updateEntry(layout, id, { label: label?.trim() || null })
}

export function createGroup(
  layout: WorkspaceLayout,
  label: string,
  newId: () => string = () => crypto.randomUUID()
): { layout: WorkspaceLayout; groupId: string } {
  const groupId = newId()
  const next = structuredClone(layout)
  next.groups.push({ id: groupId, label })
  return { layout: next, groupId }
}

export function renameGroup(
  layout: WorkspaceLayout,
  groupId: string,
  label: string
): WorkspaceLayout {
  const next = structuredClone(layout)
  next.groups = next.groups.map((group) => (group.id === groupId ? { ...group, label } : group))
  return next
}

export function deleteGroup(layout: WorkspaceLayout, groupId: string): WorkspaceLayout {
  const next = structuredClone(layout)
  next.groups = next.groups.filter((group) => group.id !== groupId)
  next.modules = next.modules.map((entry) =>
    entry.groupId === groupId ? { ...entry, groupId: null } : entry
  )
  return next
}

export function assignGroup(
  layout: WorkspaceLayout,
  id: ModuleId,
  groupId: string | null
): WorkspaceLayout {
  if (groupId !== null && !layout.groups.some((group) => group.id === groupId)) {
    throw new ValidationError(`Unknown group: ${groupId}`)
  }
  return updateEntry(layout, id, { groupId })
}

export function visibleModules(layout: WorkspaceLayout): ModuleEntry[] {
  return structuredClone(layout.modules.filter((entry) => !entry.hidden))
}

export function availableModules(layout: WorkspaceLayout): ModuleManifest[] {
  const present = new Set(layout.modules.map((entry) => entry.moduleId))
  return MODULES.filter((module) => !present.has(module.id))
}

export function requiredEntityTypeKeys(layout: WorkspaceLayout): string[] {
  const keys = layout.modules.flatMap((entry) => getModule(entry.moduleId).requiredEntityTypeKeys)
  return [...new Set(keys)]
}

function normalizeGroups(raw: unknown): LayoutGroup[] {
  const groups = new Map<string, LayoutGroup>()
  for (const candidate of Array.isArray(raw) ? raw : []) {
    if (!isRecord(candidate)) continue
    const { id, label } = candidate
    if (typeof id !== 'string' || id === '' || typeof label !== 'string' || groups.has(id)) continue
    groups.set(id, { id, label })
  }
  return [...groups.values()]
}

const RETIRED_MODULE_IDS: ReadonlySet<string> = new Set([
  'notes',
  'search',
  'assets',
  'version-history',
  'export',
  'tasks',
  'statistics',
  'dashboard',
  'characters',
  'locations',
  'timeline',
  'relationships',
  'scenes',
  'glossary'
])

function currentModuleId(moduleId: unknown, carriesNotes: boolean): ModuleId | undefined {
  const renamed = moduleId === 'notes' && carriesNotes ? 'ideas' : moduleId
  return MODULES.find((known) => known.id === renamed)?.id
}

function normalizeEntries(raw: unknown[], groups: LayoutGroup[]): ModuleEntry[] {
  const groupIds = new Set(groups.map((group) => group.id))
  const candidates = raw.filter(isRecord)
  const retired = candidates.some((candidate) => RETIRED_MODULE_IDS.has(String(candidate.moduleId)))
  const carriesNotes = retired && !candidates.some((candidate) => candidate.moduleId === 'ideas')
  const entries = new Map<ModuleId, ModuleEntry>()
  for (const candidate of candidates) {
    const { groupId, hidden, label } = candidate
    const moduleId = currentModuleId(candidate.moduleId, carriesNotes)
    if (!moduleId || entries.has(moduleId)) continue
    entries.set(moduleId, {
      moduleId,
      groupId: typeof groupId === 'string' && groupIds.has(groupId) ? groupId : null,
      hidden: typeof hidden === 'boolean' ? hidden : false,
      label: typeof label === 'string' ? label : null
    })
  }
  if (retired) {
    for (const moduleId of DEFAULT_MODULE_IDS) {
      if (!entries.has(moduleId)) entries.set(moduleId, newEntry(moduleId))
    }
  }
  return [...entries.values()]
}

export function normalizeLayout(raw: unknown, fallback: WorkspaceLayout): WorkspaceLayout {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.modules)) {
    return structuredClone(fallback)
  }
  const groups = normalizeGroups(raw.groups)
  return { version: 1, groups, modules: normalizeEntries(raw.modules, groups) }
}
