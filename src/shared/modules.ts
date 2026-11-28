import { deepFreeze } from './freeze'
import type { ModuleId, ModuleManifest } from './types'
import { ValidationError } from './validation'

function manifest(
  id: ModuleId,
  icon: string,
  scope: ModuleManifest['scope'],
  requiredEntityTypeKeys: string[] = []
): ModuleManifest {
  return { id, titleKey: `module.${id}.title`, icon, scope, requiredEntityTypeKeys }
}

export const MODULES: ModuleManifest[] = deepFreeze([
  manifest('manuscript', 'book-open', 'universal'),
  manifest('notes', 'notebook-pen', 'universal'),
  manifest('search', 'search', 'universal'),
  manifest('assets', 'images', 'universal'),
  manifest('version-history', 'history', 'universal'),
  manifest('export', 'file-output', 'universal'),
  manifest('tasks', 'list-todo', 'universal'),
  manifest('statistics', 'chart-column', 'universal'),
  manifest('dashboard', 'layout-dashboard', 'universal'),
  manifest('characters', 'users', 'fiction', ['character']),
  manifest('locations', 'map-pin', 'fiction', ['world', 'location']),
  manifest('timeline', 'calendar-clock', 'fiction', ['event']),
  manifest('relationships', 'share-2', 'fiction', ['character']),
  manifest('scenes', 'clapperboard', 'fiction'),
  manifest('glossary', 'book-a', 'fiction', ['term'])
])

export function getModule(id: ModuleId): ModuleManifest {
  const found = MODULES.find((module) => module.id === id)
  if (!found) throw new ValidationError(`Unknown module: ${id}`)
  return found
}
