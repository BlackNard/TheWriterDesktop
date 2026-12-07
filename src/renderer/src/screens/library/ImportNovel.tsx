import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'
import { useSingleFlight } from '../../components/useSingleFlight'
import { useToasts } from '../../state/toasts'

export function ImportNovel(props: { onImported(): Promise<void> }) {
  const { t } = useTranslation()
  const request = useSingleFlight()

  async function run() {
    try {
      const { projectId } = await getApi().exports.load()
      if (!projectId) return
      await props.onImported()
      useToasts.getState().show(t('export.imported'))
    } catch {
      useToasts.getState().show(t('export.importFailed'))
    }
  }

  return (
    <button type="button" disabled={request.busy} onClick={() => void request.run(run)}>
      <Icon name="file" size={16} />
      {t('export.import')}
    </button>
  )
}
