import type { ManuscriptStatus, ManuscriptType } from './types'

export const MANUSCRIPT_TYPES: readonly ManuscriptType[] = ['part', 'chapter', 'scene']

export const STATUSES: readonly ManuscriptStatus[] = ['draft', 'in_progress', 'revision', 'final']

export const TEXT_LIMITS = { synopsis: 5000, purpose: 2000, emotionalGoal: 2000 } as const

const PARENTS: Record<ManuscriptType, readonly (ManuscriptType | null)[]> = {
  part: [null],
  chapter: [null, 'part'],
  scene: ['chapter']
}

export function canContain(parent: ManuscriptType | null, child: ManuscriptType): boolean {
  return PARENTS[child].includes(parent)
}

export function holdsText(type: ManuscriptType): boolean {
  return type !== 'part'
}
