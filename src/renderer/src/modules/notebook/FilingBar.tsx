import type { BibleEntry, NoteDocument } from '@shared/types'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'

type NewKind = 'character' | 'location'

const GROUPS = [
  { kind: 'character', label: 'notebook.characters', create: 'notebook.newCharacter' },
  { kind: 'location', label: 'notebook.places', create: 'notebook.newPlace' }
] as const

export function FilingBar(props: {
  note: NoteDocument
  profiles: BibleEntry[]
  onFile(profileId: string): void
  onUnfile(profileId: string): void
  onCreate(kind: NewKind, name: string): void
}) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState<NewKind | null>(null)
  const [name, setName] = useState('')
  const filed = props.note.filedUnder.flatMap(
    (id) => props.profiles.find((profile) => profile.id === id) ?? []
  )

  function pick(value: string) {
    if (value.startsWith('new:')) {
      setName('')
      setCreating(value.slice(4) as NewKind)
    } else if (value) props.onFile(value)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const wanted = name.trim()
    if (!creating || wanted === '') return
    setCreating(null)
    props.onCreate(creating, wanted)
  }

  const nameLabel = t(
    creating === 'location' ? 'notebook.newPlaceName' : 'notebook.newCharacterName'
  )

  return (
    <div className="nb-filing">
      <span className="nb-filing-label">{t('notebook.filedUnder')}</span>
      {filed.map((profile) => (
        <button
          key={profile.id}
          type="button"
          className="bw-chip active"
          aria-label={t('notebook.unfile', { name: profile.title })}
          title={t('notebook.unfile', { name: profile.title })}
          onClick={() => props.onUnfile(profile.id)}
        >
          <bdi>{profile.title}</bdi>
          <Icon name="x" size={12} />
        </button>
      ))}
      <select
        aria-label={t('notebook.fileUnder')}
        value=""
        onChange={(event) => pick(event.target.value)}
      >
        <option value="">{t('notebook.fileUnder')}</option>
        {GROUPS.map((group) => (
          <optgroup key={group.kind} label={t(group.label)}>
            {props.profiles
              .filter(
                (profile) =>
                  profile.typeKey === group.kind && !props.note.filedUnder.includes(profile.id)
              )
              .map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.title}
                </option>
              ))}
            <option value={`new:${group.kind}`}>{t(group.create)}</option>
          </optgroup>
        ))}
      </select>
      {creating && (
        <form className="bw-folder-form" onSubmit={submit}>
          <input
            type="text"
            dir="auto"
            autoFocus
            aria-label={nameLabel}
            placeholder={nameLabel}
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                setCreating(null)
              }
            }}
          />
          <Button type="submit" variant="primary" size="sm" disabled={name.trim() === ''}>
            {t('common.create')}
          </Button>
          <Button size="sm" onClick={() => setCreating(null)}>
            {t('common.cancel')}
          </Button>
        </form>
      )}
    </div>
  )
}
