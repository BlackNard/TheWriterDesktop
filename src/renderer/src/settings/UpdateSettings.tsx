import type { UpdateState } from '@shared/updates'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { useSingleFlight } from '../components/useSingleFlight'

const POLL_MS = 500

export function UpdateSettings() {
  const { t } = useTranslation()
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const request = useSingleFlight()
  const headingId = useId()
  const status = update?.status

  useEffect(() => {
    let live = true
    getApi()
      .updates.state()
      .then((next) => live && setUpdate(next))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (status !== 'checking' && status !== 'downloading' && status !== 'installing') return
    let live = true
    const timer = setInterval(() => {
      getApi()
        .updates.state()
        .then((next) => live && setUpdate(next))
        .catch(() => {})
    }, POLL_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [status])

  function ask(action: 'check' | 'download' | 'install') {
    void request.run(async () => setUpdate(await getApi().updates[action]()))
  }

  const action = (name: 'check' | 'download' | 'install', labelKey: string) => (
    <button type="button" className="primary" onClick={() => ask(name)} disabled={request.busy}>
      {t(labelKey)}
    </button>
  )

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t('settings.updates')}</h2>
      {!update && <p className="muted">{t('common.loading')}</p>}
      {update && (
        <>
          <p>{t('settings.updatesVersion', { version: update.current })}</p>
          <div role="status">
            {status === 'unsupported' && <p className="muted">{t('settings.updatesUnsupported')}</p>}
            {status === 'checking' && <p>{t('settings.updatesChecking')}</p>}
            {status === 'current' && <p>{t('settings.updatesCurrent')}</p>}
            {status === 'available' && (
              <p>{t('settings.updatesAvailable', { version: update.version })}</p>
            )}
            {status === 'downloading' && (
              <p>{t('settings.updatesDownloading', { percent: update.percent })}</p>
            )}
            {status === 'ready' && <p>{t('settings.updatesReady', { version: update.version })}</p>}
            {status === 'installing' && <p>{t('settings.updatesInstalling')}</p>}
          </div>
          <div className="toolbar">
            {(status === 'idle' || status === 'current') && action('check', 'settings.updatesCheck')}
            {status === 'available' && action('download', 'settings.updatesDownload')}
            {status === 'ready' && action('install', 'settings.updatesInstall')}
          </div>
          {update.problem && (
            <p className="error" role="alert">
              {t(`settings.updatesProblem.${update.problem}`)}
            </p>
          )}
        </>
      )}
      {request.failure && (
        <p className="error" role="alert">
          {t(request.failure)}
        </p>
      )}
    </section>
  )
}
