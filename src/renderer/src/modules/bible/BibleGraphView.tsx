import { layoutGraph, GRAPH_SIZE } from '@shared/graphLayout'
import type { BibleEntry, BibleGraph } from '@shared/types'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'

export type GraphMode = 'map' | 'graph'

const RADIUS = 18
const ZOOMS = [0.6, 0.8, 1, 1.4, 2] as const
const initial = (title: string) => [...title.trim()][0]?.toLocaleUpperCase() ?? '?'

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
  const [zoom, setZoom] = useState(2)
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
  const placed = useMemo(
    () =>
      new Map(
        layoutGraph(
          nodes.map((node) => node.id),
          edges.map((edge) => ({ source: edge.sourceId, target: edge.targetId }))
        ).map((spot) => [spot.id, spot])
      ),
    [nodes, edges]
  )
  const title = (id: string) => entries.find((entry) => entry.id === id)?.title ?? ''
  const heading = t(mode === 'map' ? 'bible.mapTitle' : 'bible.graphTitle')

  if (failure) {
    return <ErrorBanner titleKey="bible.graphFailed" reasonKey={failure} onRetry={() => setAttempt((now) => now + 1)} />
  }
  if (!graph) return <p role="status">{t('common.loading')}</p>

  const scale = ZOOMS[zoom]
  const width = GRAPH_SIZE.width / scale
  const height = GRAPH_SIZE.height / scale
  const viewBox = `${(GRAPH_SIZE.width - width) / 2} ${(GRAPH_SIZE.height - height) / 2} ${width} ${height}`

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
          <Button icon aria-label={t('bible.zoomOut')} aria-disabled={zoom === 0} onClick={() => setZoom(Math.max(0, zoom - 1))}>
            <Icon name="zoom-out" size={16} />
          </Button>
          <Button icon aria-label={t('bible.zoomReset')} onClick={() => setZoom(2)}>
            <Icon name="maximize" size={16} />
          </Button>
          <Button
            icon
            aria-label={t('bible.zoomIn')}
            aria-disabled={zoom === ZOOMS.length - 1}
            onClick={() => setZoom(Math.min(ZOOMS.length - 1, zoom + 1))}
          >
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
        <svg
          className="graph-canvas"
          role="group"
          aria-label={heading}
          viewBox={viewBox}
        >
          {edges.map((edge) => {
            const from = placed.get(edge.sourceId)
            const to = placed.get(edge.targetId)
            if (!from || !to) return null
            return (
              <g key={edge.key} className={edge.kind === 'relation' ? 'graph-edge' : 'graph-edge mention'}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                {edge.kind === 'relation' && (
                  <text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2} textAnchor="middle">
                    {edge.label}
                  </text>
                )}
              </g>
            )
          })}
          {nodes.map((node) => {
            const spot = placed.get(node.id)
            if (!spot) return null
            return (
              <g
                key={node.id}
                className={`graph-node ${node.typeKey}`}
                role="link"
                tabIndex={0}
                aria-label={node.title}
                onClick={() => void navigate(`/project/${projectId}/bible/${node.id}`)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    void navigate(`/project/${projectId}/bible/${node.id}`)
                  }
                }}
              >
                <circle cx={spot.x} cy={spot.y} r={RADIUS} />
                <text className="graph-initial" x={spot.x} y={spot.y + 5} textAnchor="middle">
                  {initial(node.title)}
                </text>
                <text className="graph-name" x={spot.x} y={spot.y + RADIUS + 14} textAnchor="middle">
                  {node.title}
                </text>
              </g>
            )
          })}
        </svg>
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
