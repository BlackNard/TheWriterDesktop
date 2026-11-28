import type { BackupInfo } from '@shared/types'
import { useCallback, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { ErrorBanner } from '../components/ErrorBanner'
import { useSingleFlight } from '../components/useSingleFlight'
import { errorKey } from '../errors'
import { formatBackupDate, formatSize } from './format'

function BackupTable(props: { backups: BackupInfo[] }) {
  const { t, i18n } = useTranslation()
  return (
    <table className="backups">
      <thead>
        <tr>
          <th scope="col">{t('settings.backupType')}</th>
          <th scope="col">{t('settings.backupDate')}</th>
          <th scope="col">{t('settings.backupSize')}</th>
        </tr>
      </thead>
      <tbody>
        {props.backups.map((backup) => (
          <tr key={backup.file}>
            <td>{t(`backupKind.${backup.kind}`)}</td>
            <td>{formatBackupDate(backup, i18n.language)}</td>
            <td>{formatSize(backup.sizeBytes, i18n.language)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function BackupSettings() {
  const { t } = useTranslation()
  const [backups, setBackups] = useState<BackupInfo[] | null>(null)
  const [listFailure, setListFailure] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<'done' | 'failed' | null>(null)
  const backup = useSingleFlight()
  const folder = useSingleFlight()
  const headingId = useId()

  const reload = useCallback(async () => {
    try {
      setBackups(await getApi().backups.list())
      setListFailure(null)
    } catch (error) {
      setListFailure(errorKey(error))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  function backUp() {
    void backup.run(async () => {
      setOutcome(null)
      const result = await getApi().backups.runNow()
      setOutcome(result.ok ? 'done' : 'failed')
      await reload()
    })
  }

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t('settings.backups')}</h2>
      <div className="toolbar">
        <button type="button" className="primary" onClick={backUp} disabled={backup.busy}>
          {t('settings.backUpNow')}
        </button>
        <button
          type="button"
          onClick={() => void folder.run(() => getApi().backups.openFolder())}
          disabled={folder.busy}
        >
          {t('settings.openFolder')}
        </button>
      </div>
      {outcome === 'done' && <p role="status">{t('settings.backupDone')}</p>}
      {(outcome === 'failed' || backup.failure) && (
        <p className="error" role="alert">
          {t('settings.backupFailed')} {backup.failure && t(backup.failure)}
        </p>
      )}
      {folder.failure && (
        <p className="error" role="alert">
          {t('settings.openFailed')} {t(folder.failure)}
        </p>
      )}
      <h3>{t('settings.recentBackups')}</h3>
      {listFailure && (
        <ErrorBanner
          titleKey="settings.listFailed"
          reasonKey={listFailure}
          onRetry={() => void reload()}
        />
      )}
      {!backups && !listFailure && <p className="muted">{t('common.loading')}</p>}
      {backups?.length === 0 && <p className="muted">{t('settings.noBackups')}</p>}
      {backups && backups.length > 0 && <BackupTable backups={backups} />}
    </section>
  )
}
