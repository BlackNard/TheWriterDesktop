import { chaptersOf } from '@shared/outline'
import type { ExportFormat, ManuscriptItem } from '@shared/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { flushPendingEdits } from '../../state/flush'
import { useToasts } from '../../state/toasts'
import { exportLayout } from './pages/exportLayout'

type Kind = ExportFormat | 'backup'

const KINDS: readonly Kind[] = ['pdf', 'docx', 'markdown', 'backup']

export function ExportDialog(props: {
  projectId: string
  items?: ManuscriptItem[]
  only?: ManuscriptItem
  onClose(): void
}) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<Kind>('pdf')
  const [chapterId, setChapterId] = useState(props.only?.id ?? '')
  const chapters = chaptersOf(props.items ?? [])
  const kinds = props.only ? KINDS.filter((value) => value !== 'backup') : KINDS

  async function run() {
    await flushPendingEdits()
    const api = getApi().exports
    const { saved } =
      kind === 'backup'
        ? await api.save(props.projectId)
        : await api.book(props.projectId, {
            format: kind,
            chapterId: chapterId || null,
            ...(kind === 'markdown'
              ? {}
              : { pages: await exportLayout(props.projectId, chapterId || null) })
          })
    if (saved) useToasts.getState().show(t('export.done'))
    props.onClose()
  }

  return (
    <ConfirmDialog
      title={props.only ? t('export.chapterOf', { name: props.only.title }) : t('export.title')}
      confirmLabel={t('export.run')}
      tone="primary"
      onConfirm={run}
      onCancel={props.onClose}
    >
      <label className="plot-row">
        {t('export.format')}
        <select value={kind} onChange={(event) => setKind(event.target.value as Kind)}>
          {kinds.map((value) => (
            <option key={value} value={value}>
              {t(`export.kind.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {kind !== 'backup' && !props.only && (
        <label className="plot-row">
          {t('export.what')}
          <select value={chapterId} onChange={(event) => setChapterId(event.target.value)}>
            <option value="">{t('export.whole')}</option>
            {chapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="muted">{t(kind === 'backup' ? 'export.backupHint' : 'export.hint')}</p>
    </ConfirmDialog>
  )
}
