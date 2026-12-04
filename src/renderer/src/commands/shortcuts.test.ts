import { describe, expect, it } from 'vitest'
import { shortcutFor } from './shortcuts'

const pressed = (init: KeyboardEventInit, target: Element = document.body) => {
  const event = new KeyboardEvent('keydown', init)
  Object.defineProperty(event, 'target', { value: target })
  return shortcutFor(event)
}
const control = (code: string, key = '') => pressed({ code, key, ctrlKey: true })

describe('shortcuts', () => {
  it('reads letters and digits from the physical key, whatever the layout types', () => {
    expect(control('KeyK', 'ن')).toEqual({ name: 'palette' })
    expect(control('KeyN', 'ى')).toEqual({ name: 'new' })
    expect(control('Comma', 'و')).toEqual({ name: 'settings' })
    expect(control('Slash', 'ظ')).toEqual({ name: 'help' })
    expect(control('Digit0', '0')).toEqual({ name: 'library' })
    expect(control('Digit3', '3')).toEqual({ name: 'page', index: 2 })
  })

  it('opens the list with either question mark, except while typing', () => {
    expect(pressed({ key: '?', shiftKey: true })).toEqual({ name: 'help' })
    expect(pressed({ key: '؟', shiftKey: true })).toEqual({ name: 'help' })
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    for (const target of [document.createElement('input'), document.createElement('textarea'), editable]) {
      expect(pressed({ key: '?' }, target)).toBeNull()
    }
  })

  it('leaves other combinations alone', () => {
    expect(pressed({ code: 'KeyK', key: 'k' })).toBeNull()
    expect(pressed({ code: 'KeyK', ctrlKey: true, shiftKey: true })).toBeNull()
    expect(pressed({ code: 'KeyK', ctrlKey: true, altKey: true })).toBeNull()
    expect(control('Digit9', '9')).toBeNull()
    expect(control('KeyB', 'b')).toBeNull()
  })

  it('ignores a key held down and text being composed', () => {
    expect(pressed({ code: 'KeyN', ctrlKey: true, repeat: true })).toBeNull()
    expect(pressed({ code: 'KeyK', ctrlKey: true, isComposing: true })).toBeNull()
  })
})
