import type { Appearance, BibleEntry, ItemLink } from '@shared/types'
import { useCallback, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { errorKey } from '../../errors'
import { trackSave } from '../../state/flush'
import { useBibleStore } from '../../state/bibleStore'

const LABEL_LIMIT = 100

export function AppearsIn({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [found, setFound] = useState<Appearance[] | null>(null)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  useEffect(() => {
    let current = true
    setFound(null)
    getApi()
      .bible.appearances(entry.id)
      .then(
        (list) => current && setFound(list),
        () => current && setFailed(true)
      )
    return () => {
      current = false
    }
  }, [entry.id])

  return (
    <section className="profile-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('bible.appearsIn')}</h2>
      {failed && <p className="muted">{t('bible.appearsFailed')}</p>}
      {found && found.length === 0 && <p className="muted">{t('bible.appearsNowhere')}</p>}
      {found && found.length > 0 && (
        <ul className="appearances" aria-label={t('bible.appearsIn')}>
          {found.map((item) => (
            <li key={item.id}>
              <Link to={`/project/${entry.projectId}/manuscript/${item.id}`}>
                <bdi>{item.title}</bdi>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function Relationships({ entry, entries }: { entry: BibleEntry; entries: BibleEntry[] }) {
  const { t } = useTranslation()
  const [links, setLinks] = useState<ItemLink[] | null>(null)
  const [otherId, setOtherId] = useState('')
  const [label, setLabel] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const headingId = useId()
  const selectId = useId()
  const labelId = useId()

  const load = useCallback(async () => {
    try {
      setLinks(await getApi().connections.links(entry.id))
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [entry.id])

  useEffect(() => {
    setLinks(null)
    setOtherId('')
    setLabel('')
    void load()
  }, [load])

  const nameOf = (id: string) => entries.find((candidate) => candidate.id === id)?.title ?? ''
  const relations = (links ?? []).filter(
    (link) => link.kind === 'relation' && entries.some((other) => other.id === (link.sourceId === entry.id ? link.targetId : link.sourceId))
  )
  const others = entries.filter((other) => other.id !== entry.id)

  async function add() {
    if (otherId === '' || label.trim() === '') return
    setFailure(null)
    try {
      const next = await trackSave(getApi().connections.link(entry.id, otherId, label.trim()))
      setLinks(next)
      setLabel('')
      setOtherId('')
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  async function remove(link: ItemLink) {
    setFailure(null)
    try {
      await trackSave(getApi().connections.unlink(link.sourceId, link.targetId, link.label))
      await load()
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  return (
    <section className="profile-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('bible.relationships')}</h2>
      <div className="relation-form">
        <label htmlFor={selectId}>{t('bible.relatedProfile')}</label>
        <select id={selectId} value={otherId} onChange={(event) => setOtherId(event.target.value)}>
          <option value="">{t('bible.pickProfile')}</option>
          {others.map((other) => (
            <option key={other.id} value={other.id}>
              {other.title}
            </option>
          ))}
        </select>
        <label htmlFor={labelId}>{t('bible.relationType')}</label>
        <input
          id={labelId}
          type="text"
          value={label}
          maxLength={LABEL_LIMIT}
          placeholder={t('bible.relationExample')}
          onChange={(event) => setLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void add()
          }}
        />
        <button type="button" disabled={otherId === '' || label.trim() === ''} onClick={() => void add()}>
          {t('bible.addRelationship')}
        </button>
      </div>
      {failure && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
      {links && relations.length === 0 && <p className="muted">{t('bible.noRelationships')}</p>}
      {relations.length > 0 && (
        <ul className="relations" aria-label={t('bible.relationships')}>
          {relations.map((link) => {
            const otherSide = link.sourceId === entry.id ? link.targetId : link.sourceId
            return (
              <li key={`${link.sourceId}>${link.targetId}>${link.label}`}>
                <bdi>{nameOf(link.sourceId)}</bdi> <bdi className="relation-label">{link.label}</bdi>{' '}
                <bdi>{nameOf(link.targetId)}</bdi>{' '}
                <Link to={`/project/${entry.projectId}/bible/${otherSide}?tab=graph`}>{t('bible.openProfile')}</Link>
                <button
                  type="button"
                  aria-label={t('bible.removeRelationship', {
                    label: link.label,
                    name: nameOf(otherSide)
                  })}
                  onClick={() => void remove(link)}
                >
                  {t('bible.removeShort')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function ConnectionsSection({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const entries = useBibleStore((state) => state.entries) ?? []
  return (
    <>
      <AppearsIn entry={entry} />
      <Relationships entry={entry} entries={entries} />
      <p className="profile-maps">
        <Link to={`/project/${entry.projectId}/bible/map`}>{t('bible.openMap')}</Link>{' '}
        <Link to={`/project/${entry.projectId}/bible/graph`}>{t('bible.openGraph')}</Link>
      </p>
    </>
  )
}
