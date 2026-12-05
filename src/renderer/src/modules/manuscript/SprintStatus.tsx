import { sprintDeadline } from '@shared/sprints'
import type { Sprint } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSingleFlight } from '../../components/useSingleFlight'
import { useSprintStore } from '../../state/sprintStore'
import { clock, sprintWords } from './sprintText'

const TICK_MS = 500

function Running({ sprint }: { sprint: Sprint }) {
  const { t, i18n } = useTranslation()
  const finish = useSprintStore((state) => state.finish)
  const [now, setNow] = useState(Date.now)
  const stopping = useSingleFlight()
  const left = Math.ceil((sprintDeadline(sprint) - now) / 1000)
  const key = sprint.targetWords ? 'sprint.wordsOfTarget' : 'sprint.words'

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [sprint.id])

  return (
    <div className="sprint-status" role="group" aria-label={t('sprint.title')}>
      <span>
        {t('sprint.left')}{' '}
        <bdi dir="ltr">{clock(Math.min(sprint.seconds, Math.max(0, left)), i18n.language)}</bdi>
      </span>
      <span>{sprintWords(t, i18n.language, key, sprint)}</span>
      <button
        type="button"
        disabled={stopping.busy}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void stopping.run(finish)}
      >
        {t('sprint.stop')}
      </button>
      {stopping.failure && (
        <span className="error" role="alert">
          {t('sprint.stopFailed')}
        </span>
      )}
    </div>
  )
}

export function SprintStatus() {
  const sprint = useSprintStore((state) => state.sprint)
  return sprint && <Running key={sprint.id} sprint={sprint} />
}
