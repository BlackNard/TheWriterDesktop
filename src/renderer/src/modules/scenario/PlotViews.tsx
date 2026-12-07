import type { ManuscriptItem } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { ErrorBanner } from '../../components/ErrorBanner'
import { StructureView } from './StructureView'
import { ThreadsView } from './ThreadsView'
import { TimelineView } from './TimelineView'
import { usePlot } from './usePlot'

const VIEWS = { structure: StructureView, threads: ThreadsView, timeline: TimelineView }

export function PlotViews(props: {
  view: keyof typeof VIEWS
  projectId: string
  items: ManuscriptItem[]
}) {
  const { t } = useTranslation()
  const plot = usePlot(props.projectId)
  const View = VIEWS[props.view]

  if (plot.loadFailure) {
    return (
      <ErrorBanner
        titleKey="plot.loadFailed"
        reasonKey={plot.loadFailure}
        onRetry={() => void plot.reload()}
      />
    )
  }
  if (!plot.board) return <p role="status">{t('common.loading')}</p>

  return (
    <>
      {plot.failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(plot.failure)}
        </p>
      )}
      <View projectId={props.projectId} items={props.items} plot={plot} />
    </>
  )
}
