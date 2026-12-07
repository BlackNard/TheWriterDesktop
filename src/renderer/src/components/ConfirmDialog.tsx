import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from './Dialog'
import { useSingleFlight } from './useSingleFlight'

export function ConfirmDialog(props: {
  title: string
  confirmLabel: string
  tone?: 'primary' | 'danger'
  onConfirm(): Promise<void>
  onCancel(): void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const request = useSingleFlight()
  const description = useId()

  function cancel() {
    if (!request.isRunning()) props.onCancel()
  }

  return (
    <Dialog title={props.title} describedBy={description} onClose={cancel}>
      <div id={description}>{props.children}</div>
      {request.failure && (
        <p className="error" role="alert">
          {t(request.failure)}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={cancel} disabled={request.busy} data-autofocus>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className={props.tone ?? 'danger'}
          onClick={() => void request.run(props.onConfirm)}
          disabled={request.busy}
        >
          {props.confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
