import type { ManuscriptItem } from '@shared/types'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { ExportDialog } from './ExportDialog'

export function ChapterExport({ item }: { item: ManuscriptItem }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const label = t('export.chapterOf', { name: item.title })

  return (
    <>
      <button
        type="button"
        className="square-link"
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        <Icon name="file-output" size={16} />
      </button>
      {open &&
        createPortal(
          <ExportDialog projectId={item.projectId} only={item} onClose={() => setOpen(false)} />,
          document.body
        )}
    </>
  )
}
