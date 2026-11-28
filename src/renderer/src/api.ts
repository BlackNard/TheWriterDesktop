import { createApi, type WriterApi } from '@shared/ipc'

let current: WriterApi | null = null

export function getApi(): WriterApi {
  current ??= createApi(window.writer)
  return current
}

export function setApi(api: WriterApi): void {
  current = api
}
