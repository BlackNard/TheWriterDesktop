import type { Editor } from '@tiptap/core'
import { useEffect } from 'react'

function scroller(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    const scrolls = overflowY === 'auto' || overflowY === 'scroll'
    if (scrolls && node.scrollHeight > node.clientHeight) return node
  }
  return null
}

function centreCaret(editor: Editor): void {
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
    const centre = () => centreCaret(editor)
    centre()
    editor.on('selectionUpdate', centre)
    return () => {
      editor.off('selectionUpdate', centre)
    }
  }, [editor, enabled])
}
