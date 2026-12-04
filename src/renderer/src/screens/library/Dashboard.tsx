import type { LibraryOverview } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { count } from './format'

function greeting(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning'
  return hour >= 12 && hour < 18 ? 'afternoon' : 'evening'
}

export function Dashboard({ overview }: { overview: LibraryOverview }) {
  const { t, i18n } = useTranslation()
  const now = new Date()
  const { name, dailyGoal, photo } = overview.writer
  const key = greeting(now.getHours())
  const words = count(overview.wordsToday, i18n.language)
  const date = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(now)

  return (
    <header className="library-head">
      <div className="library-hello">
        {photo && <img className="writer-photo" src={photo} alt="" />}
        <div>
          <p className="muted">{date}</p>
          <p className="greeting">
            {name ? t(`library.${key}Name`, { name }) : t(`library.${key}`)}
          </p>
        </div>
      </div>
      <div className="library-today">
        <p>
          <span>
            {dailyGoal
              ? t('library.ofGoal', { number: words, goal: count(dailyGoal, i18n.language) })
              : t('library.wordsToday', { number: words })}
          </span>
          <span className="muted">
            {t('library.streak', { streak: overview.streak, best: overview.best })}
          </span>
        </p>
        {dailyGoal > 0 && (
          <progress
            aria-label={t('library.goal')}
            value={Math.min(overview.wordsToday, dailyGoal)}
            max={dailyGoal}
          />
        )}
      </div>
    </header>
  )
}
