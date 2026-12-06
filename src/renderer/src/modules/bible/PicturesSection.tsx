import { NOVEL_LIMITS } from '@shared/novel'
import { PROFILE_LIMITS } from '@shared/profiles'
import type { BibleEntry, ProfileImage } from '@shared/types'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { errorKey } from '../../errors'
import { trackSave } from '../../state/flush'

function Caption({ image, onFailure }: { image: ProfileImage; onFailure(key: string): void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(image.caption)

  useEffect(() => setText(image.caption), [image.caption])

  async function commit() {
    const next = text.trim()
    if (next === image.caption) {
      setText(image.caption)
      return
    }
    try {
      await trackSave(getApi().images.caption(image.id, next))
    } catch (error) {
      setText(image.caption)
      onFailure(errorKey(error))
    }
  }

  return (
    <input
      type="text"
      aria-label={t('bible.caption')}
      value={text}
      maxLength={PROFILE_LIMITS.caption}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}

export function PicturesSection({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [pictures, setPictures] = useState<ProfileImage[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [removing, setRemoving] = useState<ProfileImage | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const headingId = useId()

  useEffect(() => {
    let current = true
    getApi()
      .images.list(entry.id)
      .then(
        (list) => current && setPictures(list),
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [entry.id])

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    if (file.size > NOVEL_LIMITS.coverBytes) {
      setFailure('bible.pictureProblem')
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      setPictures(await trackSave(getApi().images.add(entry.id, bytes, '')))
    } catch (error) {
      setFailure(errorKey(error))
    } finally {
      setBusy(false)
    }
  }

  const full = (pictures?.length ?? 0) >= PROFILE_LIMITS.images

  return (
    <section className="profile-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('bible.pictures')}</h2>
      <div className="field">
        <label htmlFor={inputId}>{t('bible.addPicture')}</label>
        <input
          id={inputId}
          ref={input}
          type="file"
          accept="image/png,image/jpeg"
          disabled={busy || full}
          onChange={(event) => void choose(event)}
        />
        {full && <p className="muted">{t('bible.pictureLimit', { count: PROFILE_LIMITS.images })}</p>}
      </div>
      {failure && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
      {pictures && pictures.length === 0 && <p className="muted">{t('bible.noPictures')}</p>}
      {pictures && pictures.length > 0 && (
        <ul className="pictures">
          {pictures.map((picture, index) => (
            <li key={picture.id}>
              <img
                src={picture.url}
                alt={t('bible.pictureAlt', { number: index + 1, name: entry.title })}
              />
              <Caption
                image={picture}
                onFailure={(key) => setFailure(key)}
              />
              <button type="button" onClick={() => setRemoving(picture)}>
                {t('bible.removePicture', { number: index + 1 })}
              </button>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <ConfirmDialog
          title={t('bible.removeHeading')}
          confirmLabel={t('bible.removeConfirm')}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            setPictures(await trackSave(getApi().images.remove(removing.id)))
            setRemoving(null)
          }}
        >
          <p>{t('bible.removeBody')}</p>
        </ConfirmDialog>
      )}
    </section>
  )
}
