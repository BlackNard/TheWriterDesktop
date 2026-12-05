import { TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSavedField } from '../manuscript/useSavedField'

interface Target {
  line: number
  caret: number
}

export function CardPoints(props: {
  card: ManuscriptItem
  label(line: number): string
  fresh: boolean
  onFocused(): void
}) {
  const { t } = useTranslation()
  const { card, fresh, onFocused } = props
  const field = useSavedField(card.id, 'synopsis', card.synopsis)
  const lines = field.value.split('\n')
  const list = useRef<HTMLUListElement>(null)
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    if (!fresh) return
    setTarget({ line: 0, caret: 0 })
    onFocused()
  }, [fresh, onFocused])

  useEffect(() => {
    if (!target) return
    const input = list.current?.querySelectorAll('textarea')[target.line]
    input?.focus()
    input?.setSelectionRange(target.caret, target.caret)
    setTarget(null)
  }, [target])

  function change(next: string[]) {
    const value = next.join('\n')
    if (value.length <= TEXT_LIMITS.synopsis) field.onChange({ target: { value } })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    if (event.nativeEvent.isComposing) return
    const { selectionStart, selectionEnd, value } = event.currentTarget
    if (event.key === 'Enter') {
      event.preventDefault()
      const next = [...lines]
      next.splice(index, 1, value.slice(0, selectionStart), value.slice(selectionEnd))
      change(next)
      setTarget({ line: index + 1, caret: 0 })
    } else if (event.key === 'Backspace' && value === '' && lines.length > 1) {
      event.preventDefault()
      const next = lines.filter((_, line) => line !== index)
      const line = Math.max(0, index - 1)
      change(next)
      setTarget({ line, caret: next[line].length })
    }
  }

  return (
    <ul ref={list} className="card-points">
      {lines.map((line, index) => (
        <li key={index}>
          <textarea
            rows={1}
            dir="auto"
            value={line}
            aria-label={props.label(index + 1)}
            placeholder={t('plan.hint')}
            onFocus={field.onFocus}
            onBlur={field.onBlur}
            onKeyDown={(event) => onKeyDown(event, index)}
            onChange={(event) => {
              const next = [...lines]
              next[index] = event.target.value
              change(next)
            }}
          />
        </li>
      ))}
    </ul>
  )
}
