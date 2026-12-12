import type { Backlink } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'

export function Backlinks({
  projectId,
  noteId,
  ownerId,
  version
}: {
  projectId: string
  noteId: string
  ownerId: string | null
  version?: string
}) {
  const { t } = useTranslation()
  const [links, setLinks] = useState<Backlink[]>([])

  useEffect(() => {
    let current = true
    getApi()
      .notes.backlinks(noteId)
      .then(
        (found) => current && setLinks(found),
        () => undefined
      )
    return () => {
      current = false
    }
  }, [noteId, version])

  if (links.length === 0) return null

  const place = (link: Backlink) =>
    ownerId !== null && link.ownerId
      ? { to: `/project/${projectId}/bible/${link.ownerId}?tab=notes`, state: { note: link.noteId } }
      : { to: `/project/${projectId}/notebook/${link.noteId}` }

  return (
    <div className="backlinks">
      <h3>{t('bible.linkedFrom')}</h3>
      <ul>
        {links.map((link) => (
          <li key={link.noteId}>
            <Link {...place(link)}>
              <bdi>{link.noteTitle}</bdi>
            </Link>{' '}
            <span className="muted">
              <bdi>
                {link.ownerId === ''
                  ? t('notebook.generalNote')
                  : link.ownerId === ownerId
                    ? t('bible.thisProfile')
                    : link.ownerTitle}
              </bdi>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
