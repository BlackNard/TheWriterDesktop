import type { BibleProfile, Direction } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getApi } from '../../api'
import { errorKey } from '../../errors'
import { flushSave, queueSave } from '../../state/autosave'

export const profileKey = (id: string) => `profile:${id}`

type Texts = Record<string, string>

interface Pending {
  fields: Texts
  answers: Texts
}

export function useProfile(id: string) {
  const key = profileKey(id)
  const [profile, setProfile] = useState<BibleProfile | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const current = useRef<Pending>({ fields: {}, answers: {} })

  const load = useCallback(async () => {
    setFailure(null)
    try {
      await flushSave(key).catch(() => undefined)
      const loaded = await getApi().bible.get(id)
      current.current = { fields: loaded.fields, answers: loaded.answers }
      setProfile(loaded)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [id, key])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(
    () => () => {
      void flushSave(key).catch(() => undefined)
    },
    [key]
  )

  const keep = useCallback(
    (pending: Pending) => {
      current.current = pending
      setProfile((now) => (now ? { ...now, ...pending } : now))
      queueSave(key, pending, (value) =>
        getApi()
          .bible.update(id, value)
          .then(() => undefined)
      )
    },
    [id, key]
  )

  const setField = useCallback(
    (name: string, value: string) =>
      keep({ ...current.current, fields: { ...current.current.fields, [name]: value } }),
    [keep]
  )

  const setAnswer = useCallback(
    (name: string, value: string) =>
      keep({ ...current.current, answers: { ...current.current.answers, [name]: value } }),
    [keep]
  )

  const setDirection = useCallback(
    async (direction: Direction) => {
      const saved = await getApi().bible.update(id, { direction })
      setProfile((now) => (now ? { ...now, direction: saved.direction } : now))
    },
    [id]
  )

  return { profile, failure, reload: load, setField, setAnswer, setDirection }
}
