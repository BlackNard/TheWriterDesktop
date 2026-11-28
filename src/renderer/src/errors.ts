import { WriterError } from '@shared/ipc'

export function errorKey(error: unknown): string {
  return `error.${error instanceof WriterError ? error.code : 'internal'}`
}
