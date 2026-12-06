export const WRITING_PROMPTS = [
  'door',
  'letter',
  'weather',
  'secret',
  'meal',
  'argument',
  'journey',
  'object'
] as const

export type WritingPrompt = (typeof WRITING_PROMPTS)[number]
