import type { SceneColour } from './types'

export const BOARD_LIMITS = { group: 60, reach: 20000 } as const

export const TURN_KINDS = ['chapter', 'scene', 'character', 'location', 'note'] as const

export type TurnKind = (typeof TURN_KINDS)[number]

export interface IdeaCard {
  id: string
  text: string
  x: number | null
  y: number | null
  colour: SceneColour
  group: string
  became: { id: string; kind: TurnKind } | null
}

export interface IdeaBoard {
  cards: IdeaCard[]
  links: [string, string][]
}

export type CardPatch = Partial<{ x: number; y: number; colour: SceneColour; group: string }>
