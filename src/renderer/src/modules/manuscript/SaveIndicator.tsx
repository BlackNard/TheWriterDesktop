import { useTranslation } from 'react-i18next'
import { flushSave, useSaveStatus } from '../../state/autosave'

export function SaveIndicator({ saveKey }: { saveKey: string }) {
  const { t } = useTranslation()
  const state = useSaveStatus((status) => status.states[saveKey])
  if (state === 'failed') {
    return (
      <span className="save-state error">
        <span>{t('editor.notSaved')}</span>
        <button type="button" onClick={() => void flushSave(saveKey).catch(() => undefined)}>
          {t('saving.retryNow')}
        </button>
      </span>
    )
  }
  return <span className="save-state muted">{t(state ? 'editor.saving' : 'editor.saved')}</span>
}
