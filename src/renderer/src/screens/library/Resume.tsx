import { plainText } from '@shared/text'
import type { Novel } from '@shared/types'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Arrival } from '../../commands/arrival'
import { loadBody } from '../../modules/manuscript/ChapterEditor'

const EXCERPT_LIMIT = 220
const WRITE: Arrival = { write: true }

function lastLines(text: string): string {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-2)
    .join('\n')
  const characters = [...lines]
  if (characters.length <= EXCERPT_LIMIT) return lines
  const tail = characters.slice(-EXCERPT_LIMIT).join('')
  return `…${tail.slice(tail.search(/\s/) + 1).trimStart()}`
}

function useLastLines(novel: Novel | undefined): string {
  const chapter = novel?.continueAt?.id
  const [read, setRead] = useState<{ chapter: string; lines: string } | null>(null)

  useEffect(() => {
    if (!chapter) return
    let wanted = true
    loadBody(chapter)
      .then((body) => {
        if (wanted) setRead({ chapter, lines: lastLines(plainText(body)) })
      })
      .catch(() => {
        if (wanted) setRead(null)
      })
    return () => {
      wanted = false
    }
  }, [chapter, novel])

  return read && read.chapter === chapter ? read.lines : ''
}

export function Resume({ novels }: { novels: Novel[] }) {
  const { t } = useTranslation()
  const id = useId()
  const novel = novels
    .filter((entry) => entry.continueAt)
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt))[0]
  const lines = useLastLines(novel)

  if (!novel?.continueAt) return null
  const { id: chapter, title, number } = novel.continueAt

  return (
    <section className="resume" aria-labelledby={id}>
      <span className="novel-cover" aria-hidden="true">
        {novel.cover ? <img src={novel.cover} alt="" /> : [...novel.title][0]}
      </span>
      <div className="resume-body">
        <h2 id={id} dir="auto">
          {novel.title}
        </h2>
        <p className="muted">{t('library.continue', { number, title })}</p>
        {lines && (
          <p className="resume-excerpt" dir="auto">
            {lines}
          </p>
        )}
        <Link className="resume-go" to={`/project/${novel.id}/manuscript/${chapter}`} state={WRITE}>
          {t('library.resume')}
        </Link>
      </div>
    </section>
  )
}
