import { ENTITY_TYPES } from './entityTypes'
import { deepFreeze } from './freeze'
import { DEFAULT_MODULE_IDS } from './modules'
import type { Blueprint, BlueprintId } from './types'
import { ValidationError } from './validation'
import { createLayout } from './workspace'

function blueprint(
  id: BlueprintId,
  icon: string,
  entityTypeKeys: string[],
  layout: Blueprint['layout']
): Blueprint {
  return {
    id,
    labelKey: `blueprint.${id}.label`,
    descriptionKey: `blueprint.${id}.description`,
    icon,
    entityTypeKeys,
    layout
  }
}

export const BLUEPRINTS: Blueprint[] = deepFreeze([
  blueprint(
    'novel',
    'book-marked',
    ENTITY_TYPES.map((type) => type.key),
    createLayout(DEFAULT_MODULE_IDS)
  ),
  blueprint('blank', 'file', [], createLayout(['manuscript', 'ideas']))
])

export function getBlueprint(id: BlueprintId): Blueprint {
  const found = BLUEPRINTS.find((candidate) => candidate.id === id)
  if (!found) throw new ValidationError(`Unknown blueprint: ${id}`)
  return structuredClone(found)
}
