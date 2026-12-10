import type { BibleEntry, BibleGraph } from '@shared/types'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { ForceGraph, type GraphControls } from './ForceGraph'
import { errorKey } from '../../errors'

export type GraphMode = 'map' | 'graph'

export function BibleGraphView({
  projectId,
  mode,
  entries
}: {
  projectId: string
  mode: GraphMode
  entries: BibleEntry[]
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [graph, setGraph] = useState<BibleGraph | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const controls = useRef<GraphControls>(null)
  const [onlyLinked, setOnlyLinked] = useState(false)

  useEffect(() => {
    let current = true
    setFailure(null)
    getApi()
      .bible.graph(projectId)
      .then(
        (loaded) => current && setGraph(loaded),
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [projectId, attempt])

  const candidates = useMemo(
    () => entries.filter((entry) => mode === 'graph' || entry.typeKey === 'character'),
    [entries, mode]
  )
  const known = useMemo(() => new Set(candidates.map((node) => node.id)), [candidates])
  const edges = useMemo(() => {
    if (!graph) return []
    const relations = graph.relations.map((link) => ({ ...link, key: `r:${link.sourceId}>${link.targetId}>${link.label}` }))
    const mentions =
      mode === 'graph' ? graph.mentions.map((link) => ({ ...link, key: `m:${link.sourceId}>${link.targetId}` })) : []
    return [...relations, ...mentions].filter((link) => known.has(link.sourceId) && known.has(link.targetId))
  }, [graph, known, mode])
  const nodes = useMemo(() => {
    if (!onlyLinked) return candidates
    const linked = new Set(edges.flatMap((edge) => [edge.sourceId, edge.targetId]))
    return candidates.filter((node) => linked.has(node.id))
  }, [candidates, edges, onlyLinked])
  const graphNodes = useMemo(
    () => nodes.map((node) => ({ id: node.id, title: node.title, kind: node.typeKey })),
    [nodes]
  )
  const graphEdges = useMemo(
    () =>
      edges.map((edge) => ({
        key: edge.key,
        source: edge.sourceId,
        target: edge.targetId,
        label: edge.label,
        relation: edge.kind === 'relation'
      })),
    [edges]
  )
  const title = (id: string) => entries.find((entry) => entry.id === id)?.title ?? ''
  const heading = t(mode === 'map' ? 'bible.mapTitle' : 'bible.graphTitle')

  if (failure) {
    return <ErrorBanner titleKey="bible.graphFailed" reasonKey={failure} onRetry={() => setAttempt((now) => now + 1)} />
  }
  if (!graph) return <p role="status">{t('common.loading')}</p>

  return (
    <div className="bible-graph bw-graph">
      <Link className="bw-back" to={`/project/${projectId}/bible`}>
        <Icon name="arrow-left" size={16} />
        {t('bible.backToBible')}
      </Link>
      <div className="bw-head">
        <div className="bw-head-title">
          <Icon name={mode === 'map' ? 'users' : 'network'} size={22} />
          <h2>{heading}</h2>
        </div>
        <div className="bw-head-actions">
          {mode === 'graph' && (
            <label className="bw-check">
              <input
                type="checkbox"
                checked={onlyLinked}
                onChange={(event) => setOnlyLinked(event.target.checked)}
              />
              {t('bible.onlyLinked')}
            </label>
          )}
          <Button icon aria-label={t('bible.zoomOut')} onClick={() => controls.current?.zoomBy(1 / 1.35)}>
            <Icon name="zoom-out" size={16} />
          </Button>
          <Button icon aria-label={t('bible.zoomReset')} onClick={() => controls.current?.reset()}>
            <Icon name="maximize" size={16} />
          </Button>
          <Button icon aria-label={t('bible.zoomIn')} onClick={() => controls.current?.zoomBy(1.35)}>
            <Icon name="zoom-in" size={16} />
          </Button>
        </div>
      </div>
      <p className="muted">{t(mode === 'map' ? 'bible.mapHint' : 'bible.graphHint')}</p>
      {mode === 'graph' && (
        <ul className="bw-legend" aria-label={t('bible.legend')}>
          {(['character', 'location', 'term'] as const).map((kind) => (
            <li key={kind}>
              <span className={`bw-dot ${kind}`} aria-hidden="true" />
              {t(`bible.kind.${kind}`)}
            </li>
          ))}
        </ul>
      )}
      {nodes.length === 0 && <p className="muted">{t('bible.graphEmpty')}</p>}
      {nodes.length > 0 && (
        <ForceGraph
          nodes={graphNodes}
          edges={graphEdges}
          label={heading}
          controls={controls}
          onOpen={(id) => void navigate(`/project/${projectId}/bible/${id}`)}
        />
      )}
      {edges.length > 0 && (
        <ul className="graph-list" aria-label={t('bible.connections')}>
          {edges.map((edge) => (
            <li key={edge.key}>
              <Link to={`/project/${projectId}/bible/${edge.sourceId}`}>
                <bdi>{title(edge.sourceId)}</bdi>
              </Link>{' '}
              <bdi className="relation-label">{edge.kind === 'relation' ? edge.label : t('bible.mentions')}</bdi>{' '}
              <Link to={`/project/${projectId}/bible/${edge.targetId}`}>
                <bdi>{title(edge.targetId)}</bdi>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
