import { findOverused, OVERUSED_THRESHOLD } from '@shared/overused'
import { plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { rememberedThreshold, rememberThreshold } from './readingChoices'
import { useSettledDoc } from './useSettledDoc'

export function OverusedPanel({ editor }: { editor: Editor }) {
  const { t, i18n } = useTranslation()
  const doc = useSettledDoc(editor)
  const [threshold, setThreshold] = useState(rememberedThreshold)
  const found = useMemo(
    () => findOverused(plainText(doc.toJSON() as DocNode), threshold),
    [doc, threshold]
  )
  const number = (value: number) => value.toLocaleString(i18n.language)

  useEffect(() => {
    const titles = found.map(
      ({ key, count }) =>
        [key, t('overused.used', { number: count.toLocaleString(i18n.language) })] as const
    )
    editor.commands.highlightWords(new Map(titles))
  }, [editor, found, t, i18n.language])

  useEffect(
    () => () => {
      if (!editor.isDestroyed) editor.commands.highlightWords(new Map())
    },
    [editor]
  )

  function step(by: 1 | -1) {
    setThreshold(threshold + by)
    rememberThreshold(threshold + by)
  }

  const stepper = (label: string, sign: string, by: 1 | -1, limit: number) => (
    <button type="button" aria-label={t(label)} disabled={threshold === limit} onClick={() => step(by)}>
      {sign}
    </button>
  )

  return (
    <aside className="side-panel" aria-label={t('overused.title')}>
      <h2>{t('overused.title')}</h2>
      <div className="overused-threshold" role="group" aria-label={t('overused.threshold')}>
        <span>{t('overused.threshold')}</span>
        {stepper('overused.lower', '\u2212', -1, OVERUSED_THRESHOLD.min)}
        <output>{number(threshold)}</output>
        {stepper('overused.raise', '+', 1, OVERUSED_THRESHOLD.max)}
      </div>
      {found.length === 0 ? (
        <p className="muted">{t('overused.none')}</p>
      ) : (
        <ul className="overused-list">
          {found.map(({ key, word, count }) => (
            <li key={key}>
              <bdi>{word}</bdi>
              <span className="muted">{number(count)}</span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
