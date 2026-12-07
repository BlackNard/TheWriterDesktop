import { chaptersOf, childrenOf, sequenceOf } from './outline'
import type { ManuscriptItem, SceneColour } from './types'

export const PLOT_LIMITS = { title: 200, note: 2000, moment: 100, marks: 200 } as const

export type MarkKind = 'beat' | 'thread'

export interface PlotMark {
  id: string
  title: string
  note: string
  colour: SceneColour
  itemIds: string[]
}

export interface StoryPlace {
  itemId: string
  moment: string
}

export interface PlotBoard {
  beats: PlotMark[]
  threads: PlotMark[]
  story: StoryPlace[]
}

export type MarkPatch = Partial<Pick<PlotMark, 'title' | 'note' | 'colour'>>

export const BEAT_TEMPLATES = {
  three: ['setup', 'inciting', 'firstTurn', 'midpoint', 'secondTurn', 'climax', 'resolution'],
  hero: [
    'ordinary',
    'call',
    'refusal',
    'mentor',
    'threshold',
    'tests',
    'approach',
    'ordeal',
    'reward',
    'roadBack',
    'resurrection',
    'return'
  ],
  cat: [
    'openingImage',
    'themeStated',
    'setup',
    'catalyst',
    'debate',
    'breakIntoTwo',
    'bStory',
    'fun',
    'midpoint',
    'badGuys',
    'allLost',
    'darkNight',
    'breakIntoThree',
    'finale',
    'finalImage'
  ]
} as const

export type BeatTemplate = keyof typeof BEAT_TEMPLATES

export function scenesInOrder(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return sequenceOf(items).flatMap((item) =>
    item.typeKey === 'scenegroup'
      ? childrenOf(items, item.id).filter((child) => child.typeKey === 'scene')
      : [item]
  )
}

export function mappable(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return [...chaptersOf(items), ...scenesInOrder(items)]
}
