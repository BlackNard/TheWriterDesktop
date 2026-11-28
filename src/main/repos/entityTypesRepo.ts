import { ENTITY_TYPES } from '@shared/entityTypes'
import type { Db } from '../db/db'

export class EntityTypesRepo {
  constructor(private readonly db: Db) {}

  install(projectId: string, keys: readonly string[]): void {
    for (const type of ENTITY_TYPES.filter((candidate) => keys.includes(candidate.key))) {
      this.db.run(
        `INSERT INTO entity_types (project_id, key, label_key, icon, parent_key, fields)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (project_id, key) DO NOTHING`,
        projectId,
        type.key,
        type.labelKey,
        type.icon,
        type.parentKey,
        JSON.stringify(type.fields)
      )
    }
  }
}
