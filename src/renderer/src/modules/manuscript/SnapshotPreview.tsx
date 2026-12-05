import type { Direction, DocNode } from '@shared/types'
import { EditorContent, useEditor } from '@tiptap/react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../components/Dialog'
import { editorExtensions } from './editorExtensions'
import { readable } from './readable'

function ReadOnlyText({ body, name }: { body: DocNode; name: string }) {
  const extensions = useMemo(() => editorExtensions(() => ''), [])
  const editor = useEditor({
    extensions,
    content: body,
    editable: false,
    injectCSS: false,
    editorProps: { attributes: { 'aria-label': name } }
  })
  return <EditorContent editor={editor} />
}

export function SnapshotPreview(props: {
  title: string
  body: DocNode
  direction: Direction
  onClose(): void
}) {
  const { t } = useTranslation()
  const opens = useMemo(() => readable(props.body), [props.body])
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      {opens ? (
        <div className="snapshot-text" dir={props.direction}>
          <ReadOnlyText body={props.body} name={props.title} />
        </div>
      ) : (
        <p className="banner error" role="alert">
          {t('editor.unreadable')}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={props.onClose} data-autofocus>
          {t('snapshots.closePreview')}
        </button>
      </div>
    </Dialog>
  )
}
