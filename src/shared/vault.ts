export const VAULT_LIMITS = { files: 2000, fileBytes: 1024 * 1024, preview: 200 } as const

export interface VaultNote {
  key: string
  folder: string
  title: string
  preview: string
}

export interface VaultScan {
  name: string
  notes: VaultNote[]
  skipped: number
}

export interface VaultResult {
  added: number
  updated: number
  kept: number
  unchanged: number
}
