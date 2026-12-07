import type { PlotBoard } from '@shared/plot'
import type { ManuscriptItem } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { errorKey } from '../../errors'
import { flushSave, pendingValue, queueSave } from '../../state/autosave'
import { trackSave } from '../../state/flush'

export function usePlot(projectId: string) {
  const [board, setBoard] = useState<PlotBoard | null>(null)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)

  const reload = useCallback(async () => {
    try {
      setBoard(await getApi().plot.get(projectId))
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  const change = useCallback(async (action: () => Promise<PlotBoard>) => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setFailure(null)
    try {
      setBoard(await trackSave(action()))
      return true
    } catch (error) {
      setFailure(errorKey(error))
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { board, setBoard, loadFailure, failure, busy, reload, change }
}

export type Plot = ReturnType<typeof usePlot>

export function usePlotField(
  key: string,
  stored: string,
  save: (value: string) => Promise<PlotBoard>,
  saved: (board: PlotBoard) => void,
  required = false
) {
  const saveKey = `plot:${key}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(saveKey) ?? null)
  const edits = useRef(0)
  const atFocus = useRef(stored)
  const queue = (value: string) =>
    queueSave(saveKey, value, async (latest) => saved(await save(latest)))

  return {
    value: draft ?? stored,
    onFocus() {
      const value = draft ?? stored
      if (value.trim()) atFocus.current = value
    },
    onChange(event: { target: { value: string } }) {
      const { value } = event.target
      edits.current += 1
      setDraft(value)
      if (required && !value.trim()) return
      queue(value)
    },
    onBlur() {
      if (required && draft !== null && !draft.trim()) queue(atFocus.current)
      const seen = edits.current
      void flushSave(saveKey).then(
        () => {
          if (edits.current === seen) setDraft(null)
        },
        () => undefined
      )
    }
  }
}

export function useItemName(scenes: readonly ManuscriptItem[]) {
  const { t, i18n } = useTranslation()
  return (item: ManuscriptItem): string => {
    if (item.typeKey !== 'scene') return item.title
    const number = (scenes.findIndex((scene) => scene.id === item.id) + 1).toLocaleString(
      i18n.language
    )
    const about = (item.heading || item.synopsis.split('\n')[0]).trim()
    return about
      ? t('plot.sceneNamed', { number, about: [...about].slice(0, 60).join('') })
      : t('plot.scene', { number })
  }
}
