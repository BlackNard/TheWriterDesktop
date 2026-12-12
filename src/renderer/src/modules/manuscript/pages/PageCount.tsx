import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useTranslation } from 'react-i18next'
import { count } from '../../../screens/library/format'
import { pageLayout, pageOf } from './pagesExtension'

export function PageCount({ editor }: { editor: Editor }) {
  const { t, i18n } = useTranslation()
  const position = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const layout = pageLayout(current.state)
      return layout
        ? {
            page: pageOf(layout, current.state.selection.head),
            count: layout.count
          }
        : null
    },
    equalityFn: (first, second) => first?.page === second?.page && first?.count === second?.count
  })
  if (!position) return null
  return (
    <span className="page-count">
      {t('pages.position', {
        page: count(position.page, i18n.language),
        count: count(position.count, i18n.language)
      })}
    </span>
  )
}
