import { dailyPace } from '@shared/novel'
import type { EditedChapter, LibraryOverview, Sprint, WritingHistory } from '@shared/types'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'

interface Loaded {
  overview: LibraryOverview
  history: WritingHistory
  sprints: Sprint[]
}

const DAY_MS = 86_400_000

function daysOf(year: number): string[] {
  const days: string[] = []
  for (let time = Date.UTC(year, 0, 1); new Date(time).getUTCFullYear() === year; time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10))
  }
  return days
}

function level(words: number, goal: number): number {
  if (words <= 0) return 0
  const full = goal || 1000
  return Math.min(4, Math.max(1, Math.ceil((words / full) * 4)))
}

export function GoalsModule({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation()
  const [year, setYear] = useState<number | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [chosen, setChosen] = useState<{ day: string; chapters: EditedChapter[] } | null>(null)

  const reload = useCallback(async () => {
    try {
      const api = getApi()
      const overview = await api.library.overview()
      const [history, sprints] = await Promise.all([
        api.writing.history(year ?? Number(overview.today.slice(0, 4))),
        api.sprints.list(projectId)
      ])
      setLoaded({ overview, history, sprints })
      setFailure(null)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [projectId, year])

  useEffect(() => {
    void reload()
    const again = () => void reload()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [reload])

  if (failure) {
    return (
      <ErrorBanner titleKey="goals.loadFailed" reasonKey={failure} onRetry={() => void reload()} />
    )
  }
  if (!loaded) return <p role="status">{t('common.loading')}</p>

  const { overview, history, sprints } = loaded
  const number = (value: number) => value.toLocaleString(i18n.language)
  const dateOf = (day: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${day}T00:00:00Z`)
    )
  const novel = overview.novels.find((candidate) => candidate.id === projectId)
  const pace = novel
    ? dailyPace(novel.targetWords, novel.words, novel.deadline, overview.today)
    : null
  const goal = overview.writer.dailyGoal
  const words = new Map(history.days.map((entry) => [entry.day, entry.words]))
  const days = daysOf(history.year)
  const thisYear = Number(overview.today.slice(0, 4))

  async function choose(day: string) {
    try {
      setChosen({ day, chapters: await getApi().writing.edited(day) })
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  return (
    <section className="module goals">
      <header className="screen-header">
        <h1>{t('module.goals.title')}</h1>
      </header>
      <ul className="goal-stats">
        <li>
          {goal
            ? t('goals.todayOfGoal', {
                number: number(overview.wordsToday),
                goal: number(goal)
              })
            : t('goals.today', { number: number(overview.wordsToday) })}
          {goal > 0 && (
            <progress
              aria-label={t('goals.progress')}
              max={goal}
              value={Math.min(goal, overview.wordsToday)}
            />
          )}
        </li>
        <li>{t('goals.streak', { number: number(overview.streak) })}</li>
        <li>{t('goals.best', { number: number(overview.best) })}</li>
        {novel && novel.targetWords > 0 && (
          <li>
            {t('goals.novelWords', {
              number: number(novel.words),
              goal: number(novel.targetWords)
            })}
          </li>
        )}
        {novel?.deadline && (
          <li>
            {t('goals.deadline', { date: dateOf(novel.deadline) })}
            {typeof pace === 'number' && ` ${t('goals.pace', { number: number(pace) })}`}
          </li>
        )}
      </ul>

      <div className="plot-row">
        <h2>{t('goals.year', { year: String(history.year) })}</h2>
        <button type="button" onClick={() => setYear(history.year - 1)}>
          {t('goals.previousYear')}
        </button>
        <button
          type="button"
          disabled={history.year >= thisYear}
          onClick={() => setYear(history.year + 1)}
        >
          {t('goals.nextYear')}
        </button>
      </div>
      <div className="heatmap" role="group" aria-label={t('goals.map')}>
        {days.map((day, index) => {
          const count = words.get(day) ?? 0
          const label = t('goals.day', { date: dateOf(day), number: number(count) })
          return (
            <button
              key={day}
              type="button"
              className="heat-day"
              data-level={level(count, goal)}
              data-start={index === 0 ? new Date(`${day}T00:00:00Z`).getUTCDay() : undefined}
              aria-label={label}
              aria-pressed={chosen?.day === day}
              title={label}
              onClick={() => void choose(day)}
            />
          )
        })}
      </div>
      {chosen && (
        <section aria-label={dateOf(chosen.day)} aria-live="polite">
          <h3>{dateOf(chosen.day)}</h3>
          <p>{t('goals.wordsThatDay', { number: number(words.get(chosen.day) ?? 0) })}</p>
          {chosen.chapters.length === 0 ? (
            <p className="muted">{t('goals.noChapters')}</p>
          ) : (
            <ul>
              {chosen.chapters.map((chapter) => (
                <li key={chapter.chapterId}>
                  <Link to={`/project/${chapter.projectId}/manuscript/${chapter.chapterId}`}>
                    <bdi>{chapter.title}</bdi>
                  </Link>{' '}
                  <bdi className="muted">{chapter.novel}</bdi>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <h2>{t('goals.sprints')}</h2>
      {sprints.length === 0 ? (
        <p className="muted">{t('goals.noSprints')}</p>
      ) : (
        <ul className="sprint-history">
          {sprints.map((sprint) => (
            <li key={sprint.id}>
              {t('goals.sprint', {
                date: new Intl.DateTimeFormat(i18n.language, {
                  dateStyle: 'medium',
                  timeStyle: 'short'
                }).format(new Date(sprint.startedAt)),
                minutes: number(Math.round(sprint.seconds / 60)),
                words: number(sprint.words),
                goal: number(sprint.targetWords)
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
