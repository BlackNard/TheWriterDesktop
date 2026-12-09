import { NOVEL_LIMITS } from '@shared/novel'
import { PROFILE_LIMITS } from '@shared/profiles'
import type { BibleEntry, ProfileImage } from '@shared/types'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { trackSave } from '../../state/flush'

function Caption({
  image,
  onFailure,
  onSaved
}: {
  image: ProfileImage
  onFailure(key: string): void
  onSaved(image: ProfileImage): void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(image.caption)
  const saved = useRef(image.caption)

  useEffect(() => {
    saved.current = image.caption
    setText(image.caption)
  }, [image.caption, image.id])

  async function commit() {
    const next = text.trim()
    if (next === saved.current) {
      setText(saved.current)
      return
    }
    try {
      const done = await trackSave(getApi().images.caption(image.id, next))
      saved.current = done.caption
      onSaved(done)
    } catch (error) {
      setText(saved.current)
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

export function ImagesPanel({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const [pictures, setPictures] = useState<ProfileImage[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [removing, setRemoving] = useState<ProfileImage | null>(null)
  const [viewing, setViewing] = useState<number | null>(null)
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
  const shown = viewing !== null && pictures ? pictures[viewing] : null

  return (
    <section className="bw-images" aria-labelledby={headingId}>
      <div className="bw-panel-head">
        <h2 id={headingId}>{t('bible.pictures')}</h2>
        <label htmlFor={inputId} className="wbtn wbtn-primary wbtn-md">
          <Icon name="upload" size={16} />
          {t('bible.addPicture')}
        </label>
        <input
          id={inputId}
          ref={input}
          type="file"
          className="visually-hidden"
          accept="image/png,image/jpeg"
          disabled={busy || full}
          onChange={(event) => void choose(event)}
        />
      </div>
      {full && <p className="muted">{t('bible.pictureLimit', { count: PROFILE_LIMITS.images })}</p>}
      {failure && (
        <p className="bw-error" role="alert">
          {t(failure)}
        </p>
      )}
      {pictures && pictures.length === 0 && (
        <div className="bw-empty">
          <Icon name="image" size={36} />
          <p>{t('bible.noPictures')}</p>
        </div>
      )}
      {pictures && pictures.length > 0 && (
        <ul className="bw-image-grid">
          {pictures.map((picture, index) => (
            <li key={picture.id} className="bw-image-card">
              <button
                type="button"
                className="bw-image-open"
                aria-label={t('bible.openPicture', { number: index + 1 })}
                onClick={() => setViewing(index)}
              >
                <img
                  src={picture.url}
                  alt={t('bible.pictureAlt', { number: index + 1, name: entry.title })}
                />
              </button>
              <div className="bw-image-foot">
                <Caption
                  image={picture}
                  onFailure={(key) => setFailure(key)}
                  onSaved={(done) =>
                    setPictures((list) => list?.map((item) => (item.id === done.id ? done : item)) ?? list)
                  }
                />
                <Button
                  variant="danger"
                  size="sm"
                  icon
                  aria-label={t('bible.removePicture', { number: index + 1 })}
                  title={t('bible.removePicture', { number: index + 1 })}
                  onClick={() => setRemoving(picture)}
                >
                  <Icon name="trash-2" size={14} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown && viewing !== null && pictures && (
        <Dialog title={t('bible.pictureAlt', { number: viewing + 1, name: entry.title })} onClose={() => setViewing(null)}>
          <div className="bw-lightbox">
            <img src={shown.url} alt={t('bible.pictureLarge', { number: viewing + 1 })} />
            {shown.caption !== '' && <p dir="auto">{shown.caption}</p>}
            <div className="bw-lightbox-bar">
              <Button
                icon
                aria-label={t('bible.previousPicture')}
                disabled={viewing === 0}
                onClick={() => setViewing(viewing - 1)}
              >
                <Icon name="chevron-left" size={16} className="flip" />
              </Button>
              <span>
                {viewing + 1} / {pictures.length}
              </span>
              <Button
                icon
                aria-label={t('bible.nextPicture')}
                disabled={viewing >= pictures.length - 1}
                onClick={() => setViewing(viewing + 1)}
              >
                <Icon name="chevron-right" size={16} className="flip" />
              </Button>
              <Button data-autofocus onClick={() => setViewing(null)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        </Dialog>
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
