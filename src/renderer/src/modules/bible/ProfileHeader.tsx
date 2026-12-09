import type { BibleEntry } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { useBibleStore } from '../../state/bibleStore'

export function ProfileHeader({ entry, entries }: { entry: BibleEntry; entries: BibleEntry[] }) {
  const { t } = useTranslation()
  const rename = useBibleStore((state) => state.rename)
  const move = useBibleStore((state) => state.move)
  const remove = useBibleStore((state) => state.remove)
  const navigate = useNavigate()
  const [name, setName] = useState(entry.title)
  const [failure, setFailure] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => setName(entry.title), [entry.title, entry.id])

  async function commit() {
    const next = name.trim()
    if (next === entry.title) {
      setName(entry.title)
      return
    }
    if (next === '') {
      setName(entry.title)
      setFailure('error.validation')
      return
    }
    setFailure(null)
    try {
      await rename(entry.id, next)
    } catch (error) {
      setName(entry.title)
      setFailure(errorKey(error))
    }
  }

  async function setRegion(parentId: string | null) {
    setFailure(null)
    try {
      await move(entry.id, parentId)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  const hasRegions = entries.some((other) => other.parentId === entry.id)
  const homes =
    entry.typeKey === 'location' && !hasRegions
      ? entries.filter(
          (other) => other.typeKey === 'location' && other.parentId === null && other.id !== entry.id
        )
      : []

  return (
    <header className="bw-profile-head">
      <div className="bw-profile-title">
        <Icon name={entry.typeKey === 'character' ? 'user-round' : entry.typeKey === 'location' ? 'map-pin' : 'book-a'} size={20} />
        <input
          type="text"
          className="bw-profile-name"
          aria-label={t('bible.name')}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') {
              event.stopPropagation()
              setName(entry.title)
            }
          }}
        />
        <Button variant="danger" onClick={() => setConfirming(true)}>
          <Icon name="trash-2" size={16} />
          {t('common.delete')}
        </Button>
      </div>
      {homes.length > 0 || entry.parentId !== null ? (
        <label className="bw-region-pick">
          <span>{t('bible.regionOf')}</span>
          <select
            value={entry.parentId ?? ''}
            onChange={(event) => void setRegion(event.target.value || null)}
          >
            <option value="">{t('bible.noRegion')}</option>
            {[
              ...homes,
              ...entries.filter((other) => other.id === entry.parentId && !homes.includes(other))
            ].map((place) => (
              <option key={place.id} value={place.id}>
                {place.title}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {failure && (
        <p className="bw-error" role="alert">
          {t(failure)}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title={t('bible.deleteHeading', { name: entry.title })}
          confirmLabel={t('bible.deleteConfirm')}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            await remove(entry.id)
            setConfirming(false)
            void navigate(`/project/${entry.projectId}/bible`)
          }}
        >
          <p>{t(`bible.deleteBody.${entry.typeKey}`)}</p>
        </ConfirmDialog>
      )}
    </header>
  )
}
