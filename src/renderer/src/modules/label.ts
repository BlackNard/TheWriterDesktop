import { getModule } from '@shared/modules'
import type { ModuleEntry } from '@shared/types'
import type { TFunction } from 'i18next'

export function moduleLabel(entry: ModuleEntry, t: TFunction): string {
  return entry.label || t(getModule(entry.moduleId).titleKey)
}
