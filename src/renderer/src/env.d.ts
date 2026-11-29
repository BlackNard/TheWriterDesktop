import type { Bridge, LifecycleBridge, WriterApi } from '@shared/ipc'

declare global {
  interface Window {
    writer: Bridge<WriterApi>
    writerLifecycle: LifecycleBridge
  }
}
