import { layoutGraph, GRAPH_SIZE } from '@shared/graphLayout'
import type { BibleEntry, BibleGraph } from '@shared/types'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'

export type GraphMode = 'map' | 'graph'

const RADIUS = 16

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

  const nodes = useMemo(
    () => entries.filter((entry) => mode === 'graph' || entry.typeKey === 'character'),
    [entries, mode]
  )
  const known = useMemo(() => new Set(nodes.map((node) => node.id)), [nodes])
  const edges = useMemo(() => {
    if (!graph) return []
    const relations = graph.relations.map((link) => ({ ...link, key: `r:${link.sourceId}>${link.targetId}>${link.label}` }))
    const mentions =
      mode === 'graph' ? graph.mentions.map((link) => ({ ...link, key: `m:${link.sourceId}>${link.targetId}` })) : []
    return [...relations, ...mentions].filter((link) => known.has(link.sourceId) && known.has(link.targetId))
  }, [graph, known, mode])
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

  return (
    <div className="bible-graph">
      <p>
        <Link to={`/project/${projectId}/bible`}>{t('bible.backToBible')}</Link>
      </p>
      <h2>{heading}</h2>
      <p className="muted">{t(mode === 'map' ? 'bible.mapHint' : 'bible.graphHint')}</p>
      {nodes.length === 0 && <p className="muted">{t('bible.graphEmpty')}</p>}
      {nodes.length > 0 && (
        <svg
          className="graph-canvas"
          role="group"
          aria-label={heading}
          viewBox={`0 0 ${GRAPH_SIZE.width} ${GRAPH_SIZE.height}`}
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
                <text x={spot.x} y={spot.y + RADIUS + 14} textAnchor="middle">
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
