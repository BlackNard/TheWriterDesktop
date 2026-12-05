import type { Editor } from '@tiptap/core'
import { useEffect } from 'react'

const AFTER_CLICK_MS = 450

function scroller(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    const scrolls = overflowY === 'auto' || overflowY === 'scroll'
    if (scrolls && node.scrollHeight > node.clientHeight) return node
  }
  return null
}

export function centreCaret(editor: Editor): void {
  const caret = editor.view.coordsAtPos(editor.state.selection.head)
  const box = scroller(editor.view.dom)
  const middle = box
    ? box.getBoundingClientRect().top + box.clientHeight / 2
    : window.innerHeight / 2
  const top = (caret.top + caret.bottom) / 2 - middle
  if (box) box.scrollBy({ top })
  else window.scrollBy({ top })
}

export function useTypewriter(editor: Editor, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    const text = editor.view.dom
    let held = false
    let settling: ReturnType<typeof setTimeout> | undefined
    const centre = () => {
      if (editor.state.selection.empty) centreCaret(editor)
    }
    const follow = () => {
      if (!held && settling === undefined) centre()
    }
    const press = () => {
      held = true
      clearTimeout(settling)
      settling = undefined
    }
    const release = () => {
      if (!held) return
      held = false
      settling = setTimeout(() => {
        settling = undefined
        centre()
      }, AFTER_CLICK_MS)
    }
    centre()
    editor.on('selectionUpdate', follow)
    text.addEventListener('mousedown', press)
    document.addEventListener('mouseup', release)
    return () => {
      clearTimeout(settling)
      editor.off('selectionUpdate', follow)
      text.removeEventListener('mousedown', press)
      document.removeEventListener('mouseup', release)
    }
  }, [editor, enabled])
}
