const FIELDS = 'input, textarea, select, button:not(.board-handle), a'

export const isField = (target: EventTarget): boolean =>
  target instanceof Element && target.closest(FIELDS) !== null
