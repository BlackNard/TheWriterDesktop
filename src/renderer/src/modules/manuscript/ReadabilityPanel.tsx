import { easeBand, gradeBand, lixBand, measure, readingTime, type Readability } from '@shared/readability'
import { plainText } from '@shared/text'
import type { Direction, DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettledDoc } from './useSettledDoc'

type Row = [label: string, value: string]

function rows(found: Readability, t: TFunction, language: string): Row[] {
  const number = (value: number) => value.toLocaleString(language)
  const percent = (value: number) =>
    new Intl.NumberFormat(language, { style: 'percent' }).format(value / 100)
  const rated = (value: number, rating: string) => `${number(value)} · ${t(rating)}`
  const time = readingTime(found.readingMinutes)
  const measures: Row[] =
    found.direction === 'rtl'
      ? [['readability.lix', rated(found.lix, `readability.lixBand.${lixBand(found.lix)}`)]]
      : [
          ['readability.ease', rated(found.ease, `readability.easeBand.${easeBand(found.ease)}`)],
          ['readability.grade', rated(found.grade, `readability.gradeBand.${gradeBand(found.grade)}`)]
        ]
  const style: Row =
    found.direction === 'rtl'
      ? ['readability.longWords', percent(found.longWordPercent)]
      : ['readability.adverbs', number(found.adverbs)]
  const all: Row[] = [
    ...measures,
    [
      'readability.readingTime',
      t(`readability.${time.unit}`, {
        ...('hours' in time && { hours: number(time.hours) }),
        ...('minutes' in time && { minutes: number(time.minutes) }),
        ...('seconds' in time && { seconds: number(time.seconds) })
      })
    ],
    ['readability.sentences', number(found.sentences)],
    ['readability.paragraphs', number(found.paragraphs)],
    ['readability.averageSentence', number(found.averageSentence)],
    ['readability.longestSentence', number(found.longestSentence)],
    ['readability.longSentences', percent(found.longSentencePercent)],
    ['readability.averageWord', number(found.averageWordLength)],
    ['readability.richness', percent(found.richness)],
    style
  ]
  if (found.direction === 'rtl') all.push(['readability.vowelMarks', number(found.vowelMarks)])
  return all
}

export function ReadabilityPanel({ editor, direction }: { editor: Editor; direction: Direction }) {
  const { t, i18n } = useTranslation()
  const doc = useSettledDoc(editor)
  const found = useMemo(() => measure(plainText(doc.toJSON() as DocNode), direction), [doc, direction])
  return (
    <aside className="side-panel" aria-label={t('readability.title')}>
      <h2>{t('readability.title')}</h2>
      {found ? (
        <dl className="measures">
          {rows(found, t, i18n.language).map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted">{t('readability.tooShort')}</p>
      )}
    </aside>
  )
}
