import { create } from 'zustand'

export interface Toast {
  id: number
  message: string
}

interface ToastState {
  toasts: Toast[]
  show(message: string): number
  dismiss(id: number): void
  clear(): void
}

const LIFETIME_MS = 4000
const MOST_AT_ONCE = 3

let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function forget(id: number): void {
  clearTimeout(timers.get(id))
  timers.delete(id)
}

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  show(message) {
    const id = nextId++
    const kept = [...get().toasts, { id, message }]
    for (const dropped of kept.slice(0, -MOST_AT_ONCE)) forget(dropped.id)
    set({ toasts: kept.slice(-MOST_AT_ONCE) })
    timers.set(
      id,
      setTimeout(() => get().dismiss(id), LIFETIME_MS)
    )
    return id
  },
  dismiss(id) {
    forget(id)
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) })
  },
  clear() {
    for (const id of [...timers.keys()]) forget(id)
    set({ toasts: [] })
  }
}))
