import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { matchState } from './findReplace'

function selectedWords(editor: Editor): string {
  const { selection, doc } = editor.state
  if (!selection.$from.sameParent(selection.$to)) return ''
  return doc.textBetween(selection.from, selection.to)
}

export function FindPanel(props: { editor: Editor; request: number; onClose(): void }) {
  const { t } = useTranslation()
  const { editor } = props
  const [term, setTerm] = useState(() => selectedWords(editor))
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const { total, current } = useEditorState({
    editor,
    selector: ({ editor: live }) => {
      const state = matchState(live.state)
      return { total: state.matches.length, current: state.current }
    }
  })

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [props.request])

  function reveal() {
    const match = editor.view.dom.querySelector('.find-match-current')
    match?.scrollIntoView?.({ block: 'center' })
  }

  useEffect(() => {
    editor.commands.setSearch({ term, caseSensitive, after: editor.state.selection.from })
    reveal()
  }, [editor, term, caseSensitive])

  useEffect(
    () => () => {
      if (!editor.isDestroyed) editor.commands.setSearch({ term: '', caseSensitive: false })
    },
    [editor]
  )

  function step(back: boolean) {
    if (back) editor.commands.findPrevious()
    else editor.commands.findNext()
    reveal()
  }

  function backToText() {
    editor.commands.focus(null, { scrollIntoView: false })
  }

  function replaceOne() {
    editor.commands.replaceCurrent(replacement)
    reveal()
    if (matchState(editor.state).matches.length === 0) backToText()
  }

  function replaceAll() {
    editor.commands.replaceEvery(replacement)
    backToText()
  }

  function onEnter(event: KeyboardEvent, action: () => void) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    action()
  }

  const iconButton = (label: string, icon: string, onClick: () => void, disabled = false) => (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  )

  return (
    <div className="find-panel" role="search" aria-label={t('editor.findPanel')}>
      <div className="find-row">
        <input
          ref={input}
          type="text"
          dir="auto"
          aria-label={t('editor.find')}
          placeholder={t('editor.find')}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => onEnter(event, () => step(event.shiftKey))}
        />
        <bdi className="muted" dir="ltr" data-testid="find-count" aria-live="polite">
          {total ? current + 1 : 0} / {total}
        </bdi>
        <button
          type="button"
          aria-label={t('editor.matchCase')}
          title={t('editor.matchCase')}
          aria-pressed={caseSensitive}
          onClick={() => setCaseSensitive(!caseSensitive)}
        >
          <Icon name="case-sensitive" size={16} />
        </button>
        {iconButton(t('editor.previousMatch'), 'chevron-up', () => step(true), !total)}
        {iconButton(t('editor.nextMatch'), 'chevron-down', () => step(false), !total)}
        {iconButton(t('editor.closeFind'), 'x', props.onClose)}
      </div>
      <div className="find-row">
        <input
          type="text"
          dir="auto"
          aria-label={t('editor.replaceWith')}
          placeholder={t('editor.replaceWith')}
          value={replacement}
          onChange={(event) => setReplacement(event.target.value)}
          onKeyDown={(event) => onEnter(event, replaceOne)}
        />
        <button type="button" disabled={!total} onClick={replaceOne}>
          {t('editor.replace')}
        </button>
        <button type="button" disabled={!total} onClick={replaceAll}>
          {t('editor.replaceAll')}
        </button>
      </div>
    </div>
  )
}
