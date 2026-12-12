import { deepFreeze } from './freeze'
import type { ModuleId, ModuleManifest } from './types'
import { ValidationError } from './validation'

function manifest(
  id: ModuleId,
  icon: string,
  requiredEntityTypeKeys: string[] = []
): ModuleManifest {
  return { id, titleKey: `module.${id}.title`, icon, requiredEntityTypeKeys }
}

export const MODULES: ModuleManifest[] = deepFreeze([
  manifest('manuscript', 'book-open'),
  manifest('bible', 'book-marked', ['character', 'world', 'location', 'term']),
  manifest('plot', 'milestone', ['event']),
  manifest('ideas', 'lightbulb'),
  manifest('notebook', 'notebook-pen'),
  manifest('goals', 'target')
])

export const DEFAULT_MODULE_IDS: readonly ModuleId[] = ['manuscript', 'bible', 'plot', 'ideas', 'notebook']

export function getModule(id: ModuleId): ModuleManifest {
  const found = MODULES.find((module) => module.id === id)
  if (!found) throw new ValidationError(`Unknown module: ${id}`)
  return found
}
