import { useTranslation } from 'react-i18next'

export function ChapterNumber({ number, id }: { number: number; id?: string }) {
  const { i18n } = useTranslation()
  return (
    <span id={id} className="chapter-number">
      {number.toLocaleString(i18n.language)}
    </span>
  )
}
