import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/Dialog'
import { useToasts } from '../state/toasts'
import { findEntries, type Entry } from './search'
import { useEntries } from './useEntries'

export function Palette({ onClose }: { onClose(): void }) {
  const { t } = useTranslation()
  const { entries, failed } = useEntries()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const found = findEntries(entries, query)
  const active = Math.min(index, found.length - 1)
  const optionId = (position: number) => `${listId}-${position}`

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active, query])

  function run(entry: Entry) {
    onClose()
    const report = () => void useToasts.getState().show(t('palette.failed'))
    void new Promise<void>((done) => done(entry.run())).catch(report)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      if (found.length > 0) setIndex((active + step + found.length) % found.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (found[active]) run(found[active])
    }
  }

  return (
    <Dialog variant="palette" title={t('palette.title')} onClose={onClose}>
      <input
        type="text"
        role="combobox"
        className="palette-input"
        dir="auto"
        data-autofocus
        aria-label={t('palette.input')}
        placeholder={t('palette.input')}
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={found.length > 0 ? optionId(active) : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setIndex(0)
        }}
        onKeyDown={onKeyDown}
      />
      {failed && (
        <p className="banner error" role="alert">
          {t('palette.loadFailed')}
        </p>
      )}
      <ul
        className="palette-list"
        role="listbox"
        id={listId}
        ref={list}
        aria-label={t('palette.results')}
      >
        {found.map((entry, position) => (
          <li
            key={entry.id}
            id={optionId(position)}
            role="option"
            aria-selected={position === active}
            onMouseMove={() => setIndex(position)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(entry)}
          >
            <bdi>{entry.label}</bdi>
            <span className="muted">{entry.kind}</span>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="palette-none muted">{t('palette.none')}</p>}
    </Dialog>
  )
}
