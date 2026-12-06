import type { Editor } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useEffect, useState } from 'react'

const PAUSE_MS = 500

export function useSettledDoc(editor: Editor): DocumentNode {
  const [doc, setDoc] = useState(() => editor.state.doc)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setDoc(editor.state.doc), PAUSE_MS)
    }
    setDoc(editor.state.doc)
    editor.on('update', wait)
    return () => {
      clearTimeout(timer)
      editor.off('update', wait)
    }
  }, [editor])

  return doc
}
