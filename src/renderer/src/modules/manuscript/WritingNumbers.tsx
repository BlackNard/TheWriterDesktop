import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { count } from '../../screens/library/format'
import { useWritingStore } from '../../state/writingStore'

export function WritingNumbers(props: { text?: { words: number; characters: number } }) {
  const { t, i18n } = useTranslation()
  const { session, today, goal, load } = useWritingStore()
  const number = (value: number) => count(value, i18n.language)

  useEffect(() => {
    void load()
  }, [load])

  return (
    <span className="writing-numbers muted">
      {props.text && (
        <>
          <span>{t('manuscript.words', { number: number(props.text.words) })}</span>
          <span>{t('editor.characters', { number: number(props.text.characters) })}</span>
        </>
      )}
      <span>{t('editor.session', { number: number(session) })}</span>
      {today !== null && (
        <span>
          {goal
            ? t('editor.todayOfGoal', { number: number(today), goal: number(goal) })
            : t('editor.today', { number: number(today) })}
        </span>
      )}
    </span>
  )
}
