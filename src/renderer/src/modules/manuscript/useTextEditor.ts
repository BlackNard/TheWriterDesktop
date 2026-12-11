import { countCharacters, countWords, plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useEditor, useEditorState } from '@tiptap/react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { flushSave, queueSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSprintStore } from '../../state/sprintStore'
import { useWritingStore } from '../../state/writingStore'
import { editorExtensions } from './editorExtensions'
import type { PagesController } from './pages/pagesExtension'
import { cleanPastedHtml } from './pastedHtml'

export const bodyKey = (id: string) => `body:${id}`

export function saveBody(id: string, doc: DocumentNode): Promise<void> {
  return getApi()
    .manuscript.saveBody(id, doc.toJSON() as DocNode)
    .then((saved) => {
      useManuscriptStore.getState().bodySaved(id, saved)
      useWritingStore.getState().saved(saved)
      useSprintStore.getState().saved(saved.sprintWords)
    })
}

export function useTextEditor(
  id: string,
  name: string,
  body: DocNode | null,
  pages: PagesController | null = null
) {
  const { t, i18n } = useTranslation()
  const key = bodyKey(id)
  const [tooLarge, setTooLarge] = useState(false)
  const extensions = useMemo(
    () =>
      editorExtensions(() => i18n.t('editor.placeholder'), setTooLarge, {
        pageBreakKey: true,
        pages: pages ?? undefined
      }),
    [i18n, pages]
  )
  const label = t('editor.text', { name })

  const editor = useEditor({
    extensions,
    content: body ?? '',
    injectCSS: false,
    editorProps: {
      attributes: {
        class: 'page-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        spellcheck: 'true'
      },
      transformPastedHTML: cleanPastedHtml
    },
    onUpdate: ({ editor: current }) => {
      if (!current.isEditable) return
      queueSave(key, current.state.doc, (doc) => saveBody(id, doc))
    }
  })

  const shown = useEditorState({
    editor,
    selector: ({ editor: current }) => current.state.doc,
    equalityFn: (first, second) => first === second
  })
  const { words, characters } = useMemo(() => {
    const text = plainText(shown.toJSON() as DocNode)
    return { words: countWords(text), characters: countCharacters(text) }
  }, [shown])

  useEffect(() => {
    editor.view.dom.setAttribute('aria-label', label)
  }, [editor, label])

  useEffect(
    () => () => {
      void flushSave(key).catch(() => undefined)
    },
    [key]
  )

  return { editor, key, words, characters, tooLarge }
}
