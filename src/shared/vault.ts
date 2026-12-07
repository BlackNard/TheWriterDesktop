export const VAULT_KINDS = [
  'character',
  'location',
  'term',
  'note',
  'idea',
  'chapter',
  'skip'
] as const

export type VaultKind = (typeof VAULT_KINDS)[number]

export const VAULT_LIMITS = { files: 2000, fileBytes: 1024 * 1024, preview: 200 } as const

export interface VaultNote {
  key: string
  folder: string
  title: string
  preview: string
  length: number
  suggestion: VaultKind
}

export interface VaultScan {
  name: string
  notes: VaultNote[]
  skipped: number
}

export type VaultOwner = { entryId: string } | { key: string }

export interface VaultChoice {
  key: string
  kind: VaultKind
  owner?: VaultOwner
}

export interface VaultResult {
  profiles: number
  notes: number
  ideas: number
  chapters: number
}
