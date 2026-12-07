import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation } from 'react-router'
import { arrivalOf } from '../../commands/arrival'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useManuscript } from '../manuscript/useManuscript'
import { EventsView } from './EventsView'
import { PlotViews } from './PlotViews'
import { ScenesBoard } from './ScenesBoard'

const VIEWS = ['events', 'scenes', 'structure', 'threads', 'timeline'] as const

export function ScenarioModule({ projectId, itemId }: { projectId: string; itemId?: string }) {
  const { t } = useTranslation()
  const { items, failure, loadFailure, reload } = useManuscript(projectId)
  const base = `/project/${projectId}/plot`
  const view = itemId ?? 'events'
  const location = useLocation()
  const arrival = arrivalOf(location.state).card ? location.key : ''

  const known = VIEWS.find((name) => name === view)
  if (!known) return <Navigate to={base} replace />

  if (loadFailure) {
    return (
      <ErrorBanner
        titleKey="plan.loadFailed"
        reasonKey={loadFailure}
        onRetry={() => void reload()}
      />
    )
  }

  return (
    <section className="scenario">
      <header className="screen-header">
        <h1>{t('module.plot.title')}</h1>
        <nav className="scenario-tabs" aria-label={t('plan.views')}>
          {VIEWS.map((name) => (
            <Link
              key={name}
              to={`${base}/${name}`}
              aria-current={view === name ? 'page' : undefined}
            >
              {t(`plan.${name}`)}
            </Link>
          ))}
        </nav>
      </header>
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      {!items ? (
        <p role="status">{t('common.loading')}</p>
      ) : known === 'events' ? (
        <EventsView key={arrival} items={items} />
      ) : known === 'scenes' ? (
        <ScenesBoard key={arrival} items={items} />
      ) : (
        <PlotViews key={known} view={known} projectId={projectId} items={items} />
      )}
    </section>
  )
}
