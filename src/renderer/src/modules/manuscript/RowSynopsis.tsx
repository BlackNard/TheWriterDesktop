import { TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useSavedField } from './useSavedField'

const RELEASES = ['pointerup', 'pointercancel', 'dragend']

function useAfterPress(watching: boolean, leave: () => void) {
  const pressed = useRef(false)
  const [waiting, setWaiting] = useState(false)
  const latest = useRef(leave)
  latest.current = leave

  useEffect(() => {
    if (!watching) return
    const press = () => {
      pressed.current = true
    }
    const lift = () => {
      pressed.current = false
    }
    const lifts = [...RELEASES, 'keydown']
    document.addEventListener('pointerdown', press, true)
    for (const type of lifts) document.addEventListener(type, lift, true)
    return () => {
      lift()
      document.removeEventListener('pointerdown', press, true)
      for (const type of lifts) document.removeEventListener(type, lift, true)
    }
  }, [watching])

  useEffect(() => {
    if (!waiting) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const released = () => {
      timer = setTimeout(() => {
        setWaiting(false)
        latest.current()
      })
    }
    for (const type of RELEASES) document.addEventListener(type, released, true)
    return () => {
      clearTimeout(timer)
      for (const type of RELEASES) document.removeEventListener(type, released, true)
    }
  }, [waiting])

  return {
    leaveWhenReleased() {
      if (pressed.current) setWaiting(true)
      else leave()
    },
    stay: () => setWaiting(false)
  }
}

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
  const press = useAfterPress(editing, () => props.onEditing(false))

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

  function onFocus() {
    press.stay()
    field.onFocus()
  }

  function onBlur(event: FocusEvent<HTMLTextAreaElement>) {
    field.onBlur()
    if (document.activeElement !== event.currentTarget) press.leaveWhenReleased()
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
        onFocus={onFocus}
        onChange={field.onChange}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          returning.current = true
          field.onBlur()
          props.onEditing(false)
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
