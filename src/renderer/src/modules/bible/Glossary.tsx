import type { BibleEntry, BibleProfile } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'

function Definition({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [profile, setProfile] = useState<BibleProfile | null>(null)

  useEffect(() => {
    let current = true
    getApi()
      .bible.get(entry.id)
      .then(
        (loaded) => current && setProfile(loaded),
        () => undefined
      )
    return () => {
      current = false
    }
  }, [entry.id])

  const aliases = profile?.fields.aliases ?? ''
  const definition = profile?.fields.definition ?? ''
  const origin = profile?.fields.origin ?? ''
  return (
    <div className="bw-gloss-body" dir={profile?.direction}>
      {!profile && <p className="muted">{t('common.loading')}</p>}
      {profile && definition === '' && <p className="muted">{t('bible.noDefinition')}</p>}
      {definition !== '' && <p className="bw-gloss-text">{definition}</p>}
      {aliases !== '' && (
        <p className="muted">
          {t('bible.field.term.aliases')}: <bdi>{aliases}</bdi>
        </p>
      )}
      {origin !== '' && (
        <p className="muted">
          {t('bible.field.term.origin')}: <bdi>{origin}</bdi>
        </p>
      )}
      <Link to={`/project/${entry.projectId}/bible/${entry.id}`}>{t('bible.openProfile')}</Link>
    </div>
  )
}

export function Glossary({ entries, label }: { entries: BibleEntry[]; label: string }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ul className="bw-glossary" aria-label={label}>
      {entries.map((entry) => {
        const expanded = open === entry.id
        return (
          <li key={entry.id} className="bw-gloss-item">
            <button
              type="button"
              className="bw-gloss-head"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : entry.id)}
            >
              <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16} className="flip" />
              <bdi>{entry.title}</bdi>
            </button>
            {expanded && <Definition entry={entry} />}
          </li>
        )
      })}
    </ul>
  )
}
