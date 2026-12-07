import { clampThreshold, OVERUSED_THRESHOLD } from '@shared/overused'

export type ReadingPanel = 'readability' | 'overused'
export type SidePanel = ReadingPanel | 'snapshots' | 'sprint' | 'bible'

const PANEL_KEY = 'writing.panel'
const THRESHOLD_KEY = 'writing.overusedThreshold'

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function keep(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    return
  }
}

export function rememberedPanel(): ReadingPanel | null {
  const stored = recall(PANEL_KEY)
  return stored === 'readability' || stored === 'overused' ? stored : null
}

export function rememberPanel(panel: Exclude<SidePanel, 'sprint'> | null): void {
  keep(PANEL_KEY, panel === 'readability' || panel === 'overused' ? panel : null)
}

export function rememberedThreshold(): number {
  const stored = recall(THRESHOLD_KEY)
  return stored === null ? OVERUSED_THRESHOLD.initial : clampThreshold(Number(stored))
}

export function rememberThreshold(threshold: number): void {
  keep(THRESHOLD_KEY, String(threshold))
}
