import type { BackupInfo } from '@shared/types'

const KILOBYTE = 1024
const MEGABYTE = KILOBYTE * 1024

export function formatBackupDate(backup: BackupInfo, language: string): string {
  const date = new Date(backup.createdAt)
  if (Number.isNaN(date.getTime())) return backup.createdAt
  const options: Intl.DateTimeFormatOptions =
    backup.kind === 'daily' ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' }
  return new Intl.DateTimeFormat(language, options).format(date)
}

export function formatSize(bytes: number, language: string): string {
  const large = bytes >= MEGABYTE
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: large ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: 1
  }).format(bytes / (large ? MEGABYTE : KILOBYTE))
}
