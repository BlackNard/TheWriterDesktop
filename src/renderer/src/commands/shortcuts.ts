export type Shortcut =
  | { name: 'palette' | 'help' | 'library' | 'settings' | 'new' | 'capture' }
  | { name: 'page'; index: number }

export interface Row {
  keys: string[]
  label: string
}

const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
const QUESTION_MARKS = ['?', '؟']

const BY_CODE: Record<string, Shortcut> = {
  KeyK: { name: 'palette' },
  KeyN: { name: 'new' },
  Slash: { name: 'help' },
  Comma: { name: 'settings' },
  Digit0: { name: 'library' },
  Digit1: { name: 'page', index: 0 },
  Digit2: { name: 'page', index: 1 },
  Digit3: { name: 'page', index: 2 },
  Digit4: { name: 'page', index: 3 },
  Digit5: { name: 'page', index: 4 }
}

export function shortcutFor(event: KeyboardEvent): Shortcut | null {
  if (event.isComposing || event.repeat || event.altKey) return null
  if (event.ctrlKey || event.metaKey) {
    if (event.shiftKey) return event.code === 'KeyI' ? { name: 'capture' } : null
    if (!Object.hasOwn(BY_CODE, event.code)) return null
    return BY_CODE[event.code]
  }
  if (!QUESTION_MARKS.includes(event.key)) return null
  const typing = event.target instanceof Element && event.target.closest(TYPING) !== null
  return typing ? null : { name: 'help' }
}

export const SHORTCUT_SECTIONS: { id: string; rows: Row[] }[] = [
  {
    id: 'everywhere',
    rows: [
      { keys: ['Ctrl+K'], label: 'palette' },
      { keys: ['Ctrl+Shift+I'], label: 'capture' },
      { keys: ['?', 'Ctrl+/'], label: 'help' },
      { keys: ['Ctrl+0'], label: 'library' },
      { keys: ['Ctrl+1 … Ctrl+5'], label: 'pages' },
      { keys: ['Ctrl+N'], label: 'new' },
      { keys: ['Ctrl+,'], label: 'settings' }
    ]
  },
  {
    id: 'writing',
    rows: [
      { keys: ['Ctrl+S'], label: 'save' },
      { keys: ['Ctrl+F', 'Ctrl+H'], label: 'find' },
      { keys: ['Ctrl+B'], label: 'bold' },
      { keys: ['Ctrl+I'], label: 'italic' },
      { keys: ['Ctrl+U'], label: 'underline' },
      { keys: ['Ctrl+Z'], label: 'undo' },
      { keys: ['Ctrl+Y'], label: 'redo' },
      { keys: ['Esc'], label: 'leave' }
    ]
  },
  {
    id: 'cards',
    rows: [
      { keys: ['↑ ↓ ← →'], label: 'boardMove' },
      { keys: ['Esc'], label: 'cancelDrag' }
    ]
  }
]
