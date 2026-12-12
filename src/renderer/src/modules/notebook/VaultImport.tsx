import type { VaultResult, VaultScan } from '@shared/vault'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { flushPendingEdits, trackSave } from '../../state/flush'

export function VaultImport({ projectId, onDone }: { projectId: string; onDone(): void }) {
  const { t } = useTranslation()
  const [scan, setScan] = useState<VaultScan | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<VaultResult | null>(null)

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setFailure(null)
    try {
      return await action()
    } catch (error) {
      setFailure(errorKey(error))
      return undefined
    } finally {
      setBusy(false)
    }
  }

  async function open() {
    const found = await run(() => getApi().vault.scan())
    if (!found) return
    setDone(null)
    setScan(found)
  }

  async function apply() {
    const result = await run(async () => {
      await flushPendingEdits()
      return trackSave(getApi().vault.apply(projectId))
    })
    if (!result) return
    setDone(result)
    onDone()
  }

  function close() {
    if (busy) return
    setScan(null)
    setFailure(null)
  }

  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => void open()}>
        <Icon name="folder-input" size={14} />
        {t('vault.open')}
      </Button>
      {failure && !scan && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
      {scan && (
        <Dialog title={t('vault.title', { name: scan.name })} onClose={close}>
          <div>
            {done ? (
              <p role="status">{t('vault.done', { ...done })}</p>
            ) : (
              <>
                <p className="muted">{t('vault.hint')}</p>
                {scan.skipped > 0 && <p>{t('vault.skipped', { number: scan.skipped })}</p>}
                {scan.notes.length === 0 && <p>{t('vault.none')}</p>}
              </>
            )}
            {failure && (
              <p className="error" role="alert">
                {t(failure)}
              </p>
            )}
          </div>
          <div className="actions">
            <Button size="sm" disabled={busy} onClick={close}>
              {t(done ? 'vault.close' : 'common.cancel')}
            </Button>
            {!done && scan.notes.length > 0 && (
              <Button variant="primary" size="sm" disabled={busy} onClick={() => void apply()}>
                {t('vault.run', { number: scan.notes.length })}
              </Button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
