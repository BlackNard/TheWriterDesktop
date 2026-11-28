import { deepFreeze } from './freeze'
import type { EntityTypeDef } from './types'

function entityType(key: string, icon: string, parentKey: string | null = null): EntityTypeDef {
  return { key, labelKey: `entityType.${key}.label`, icon, parentKey, fields: [] }
}

export const ENTITY_TYPES: EntityTypeDef[] = deepFreeze([
  entityType('character', 'user-round'),
  entityType('world', 'globe'),
  entityType('location', 'map-pin', 'world'),
  entityType('event', 'calendar'),
  entityType('term', 'book-a')
])
