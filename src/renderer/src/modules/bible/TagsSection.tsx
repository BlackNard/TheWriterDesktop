import type { BibleEntry } from '@shared/types'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { errorKey } from '../../errors'
import { trackSave } from '../../state/flush'
import { useBibleStore } from '../../state/bibleStore'

function parse(text: string): string[] {
  return text
    .split(/[,،]/u)
    .map((part) => part.trim().replace(/^#+/u, ''))
    .filter((part) => part !== '')
}

export function TagsSection({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [saved, setSaved] = useState<string[] | null>(null)
  const [text, setText] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const inputId = useId()

  useEffect(() => {
    let current = true
    getApi()
      .connections.tags(entry.id)
      .then(
        (tags) => {
          if (!current) return
          setSaved(tags)
          setText(tags.join(', '))
        },
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [entry.id])

  async function commit() {
    if (saved === null) return
    const wanted = parse(text)
    if (wanted.join('\n') === saved.join('\n')) {
      setText(saved.join(', '))
      return
    }
    setFailure(null)
    try {
      const tags = await trackSave(getApi().connections.setTags(entry.id, wanted))
      setSaved(tags)
      setText(tags.join(', '))
      await useBibleStore.getState().load(entry.projectId)
    } catch (error) {
      setText(saved.join(', '))
      setFailure(errorKey(error))
    }
  }

  const fromNotes = entry.tags.filter((tag) => !(saved ?? []).includes(tag))

  return (
    <section className="profile-section">
      <div className="field">
        <label htmlFor={inputId}>{t('bible.tags')}</label>
        <input
          id={inputId}
          type="text"
          value={text}
          disabled={saved === null}
          placeholder={t('bible.tagsHint')}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </div>
      {fromNotes.length > 0 && (
        <p className="muted">
          {t('bible.tagsOfNotes')}:{' '}
          {fromNotes.map((tag) => (
            <bdi key={tag}>#{tag} </bdi>
          ))}
        </p>
      )}
      {failure && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
    </section>
  )
}
