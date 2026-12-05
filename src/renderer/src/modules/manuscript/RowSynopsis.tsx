import { TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useSavedField } from './useSavedField'

export function RowSynopsis(props: {
  item: ManuscriptItem
  editing: boolean
  onEditing(editing: boolean): void
}) {
  const { t } = useTranslation()
  const { item, editing } = props
  const field = useSavedField(item.id, 'synopsis', item.synopsis)
  const rest = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const returning = useRef(false)
  const name = { name: item.title }
  const written = field.value.trim() !== ''

  useEffect(() => {
    if (editing) {
      const box = input.current
      box?.focus()
      box?.setSelectionRange(box.value.length, box.value.length)
    } else if (returning.current) {
      returning.current = false
      rest.current?.focus()
    }
  }, [editing])

  function close() {
    field.onBlur()
    props.onEditing(false)
  }

  if (editing) {
    return (
      <textarea
        ref={input}
        className="node-synopsis-input"
        aria-label={t('manuscript.synopsisOf', name)}
        dir="auto"
        rows={3}
        maxLength={TEXT_LIMITS.synopsis}
        value={field.value}
        onFocus={field.onFocus}
        onChange={field.onChange}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          returning.current = true
          close()
        }}
      />
    )
  }

  const label = t(written ? 'manuscript.editSynopsis' : 'manuscript.addSynopsis', name)
  return (
    <button
      ref={rest}
      type="button"
      className={written ? 'node-synopsis' : 'node-synopsis-add'}
      aria-label={label}
      title={label}
      onClick={() => props.onEditing(true)}
    >
      {written ? <span dir="auto">{field.value}</span> : <Icon name="notebook-pen" size={16} />}
    </button>
  )
}
