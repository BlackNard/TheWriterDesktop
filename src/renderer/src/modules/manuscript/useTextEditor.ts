import { countWords, plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useEditor, useEditorState } from '@tiptap/react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { flushSave, queueSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { editorExtensions } from './editorExtensions'
import { cleanPastedHtml } from './pastedHtml'

export const bodyKey = (id: string) => `body:${id}`

export function saveBody(id: string, doc: DocumentNode): Promise<void> {
  return getApi()
    .manuscript.saveBody(id, doc.toJSON() as DocNode)
    .then((saved) => useManuscriptStore.getState().bodySaved(id, saved))
}

export function useTextEditor(id: string, name: string, body: DocNode | null) {
  const { t, i18n } = useTranslation()
  const key = bodyKey(id)
  const [tooLarge, setTooLarge] = useState(false)
  const extensions = useMemo(
    () => editorExtensions(() => i18n.t('editor.placeholder'), setTooLarge),
    [i18n]
  )
  const label = t('editor.text', { name })

  const editor = useEditor({
    extensions,
    content: body ?? '',
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        spellcheck: 'true'
      },
      transformPastedHTML: cleanPastedHtml
    },
    onUpdate: ({ editor: current }) => {
      queueSave(key, current.state.doc, (doc) => saveBody(id, doc))
    }
  })

  const words = useEditorState({
    editor,
    selector: ({ editor: current }) => current.state.doc,
    equalityFn: (first, second) => first === second
  })
  const count = useMemo(() => countWords(plainText(words.toJSON() as DocNode)), [words])

  useEffect(() => {
    editor.view.dom.setAttribute('aria-label', label)
  }, [editor, label])

  useEffect(
    () => () => {
      void flushSave(key).catch(() => undefined)
    },
    [key]
  )

  return { editor, key, count, tooLarge }
}
