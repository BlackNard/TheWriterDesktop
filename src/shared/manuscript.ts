import type { ManuscriptStatus, ManuscriptType, SceneColour, SceneReadiness } from './types'

export const MANUSCRIPT_TYPES: readonly ManuscriptType[] = [
  'chapter',
  'scene',
  'scenegroup',
  'event'
]

export const BOARD_LIMIT = 20000

export const STATUSES: readonly ManuscriptStatus[] = ['draft', 'in_progress', 'revision', 'final']

export const READINESS: readonly SceneReadiness[] = ['idea', 'ready', 'written']

export const COLOURS: readonly SceneColour[] = ['none', 'red', 'amber', 'green', 'blue', 'violet']

export const TEXT_LIMITS = {
  synopsis: 20000,
  purpose: 2000,
  emotionalGoal: 2000,
  heading: 200,
  characters: 500,
  place: 200,
  time: 200,
  goal: 2000,
  conflict: 2000,
  outcome: 2000
} as const

const PARENTS: Record<ManuscriptType, readonly (ManuscriptType | null)[]> = {
  chapter: [null],
  scene: [null, 'scenegroup'],
  scenegroup: [null],
  event: [null],
  freewrite: []
}

export function canContain(parent: ManuscriptType | null, child: ManuscriptType): boolean {
  return PARENTS[child].includes(parent)
}

export function holdsText(type: ManuscriptType): boolean {
  return type === 'chapter' || type === 'freewrite'
}
