import type { Bridge, WriterApi } from '@shared/ipc'

declare global {
  interface Window {
    writer: Bridge<WriterApi>
  }
}
