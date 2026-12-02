import { TEXT_LIMITS } from '@shared/manuscript'
import { foldForSearch } from '@shared/text'
import type { ManuscriptItem } from '@shared/types'
import { pendingValue } from '../../state/autosave'

export type SceneTextKey = keyof typeof TEXT_LIMITS

export const DETAIL_KEYS = ['characters', 'place', 'time', 'goal', 'conflict', 'outcome'] as const

const WRITTEN: readonly SceneTextKey[] = ['heading', 'synopsis', ...DETAIL_KEYS]

export const sceneText = (scene: ManuscriptItem, key: SceneTextKey): string =>
  pendingValue<string>(`field:${scene.id}:${key}`) ?? scene[key]

export const hasNotes = (scene: ManuscriptItem): boolean =>
  WRITTEN.some((key) => sceneText(scene, key).trim() !== '')

export function matches(scene: ManuscriptItem, query: string): boolean {
  const wanted = foldForSearch(query.trim())
  return WRITTEN.some((key) => foldForSearch(sceneText(scene, key)).includes(wanted))
}
