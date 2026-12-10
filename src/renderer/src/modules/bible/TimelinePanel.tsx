import type { Appearance, BibleEntry, ManuscriptItem } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'

export function TimelinePanel({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [chapters, setChapters] = useState<ManuscriptItem[] | null>(null)
  const [found, setFound] = useState<Appearance[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([getApi().manuscript.list(entry.projectId), getApi().bible.appearances(entry.id)]).then(
      ([items, list]) => {
        if (!current) return
        setChapters(
          items
            .filter((item) => item.typeKey === 'chapter')
            .sort((first, second) => first.position - second.position)
        )
        setFound(list)
      },
      () => current && setFailed(true)
    )
    return () => {
      current = false
    }
  }, [entry.id, entry.projectId])

  if (failed) return <p className="muted">{t('bible.appearsFailed')}</p>
  if (!chapters || !found) return <p role="status">{t('common.loading')}</p>

  const named = new Set(found.map((item) => item.id))
  const elsewhere = found.filter((item) => !chapters.some((chapter) => chapter.id === item.id))
  return (
    <section className="bw-timeline" aria-label={t('bible.view.timeline')}>
      {chapters.length === 0 && <p className="muted">{t('manuscript.empty')}</p>}
      <ol className="bw-chapters">
        {chapters.map((chapter, index) => {
          const appears = named.has(chapter.id)
          return (
            <li key={chapter.id} className={appears ? 'bw-chapter appears' : 'bw-chapter'}>
              <Link to={`/project/${entry.projectId}/manuscript/${chapter.id}`}>
                <span className="bw-chapter-number">{index + 1}</span>
                <bdi className="bw-chapter-title">{chapter.title}</bdi>
                <span className={appears ? 'bw-badge on' : 'bw-badge'}>
                  {t(appears ? 'bible.appears' : 'bible.absent')}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
      {elsewhere.length > 0 && (
        <div>
          <h2>{t('bible.alsoIn')}</h2>
          <ul className="appearances" aria-label={t('bible.alsoIn')}>
            {elsewhere.map((item) => (
              <li key={item.id}>
                <Link to={`/project/${entry.projectId}/manuscript/${item.id}`}>
                  <bdi>{item.title}</bdi>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
