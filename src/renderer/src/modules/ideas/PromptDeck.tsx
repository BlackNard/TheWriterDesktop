import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIdeasStore } from '../../state/ideasStore'
import { useToasts } from '../../state/toasts'
import { trackSave } from '../../state/flush'

export const DECKS = { writing: 20, whatIf: 20 } as const

type Deck = keyof typeof DECKS

function another(size: number, current: number): number {
  const next = Math.floor(Math.random() * (size - 1))
  return next >= current ? next + 1 : next
}

function DeckCard({ deck, projectId }: { deck: Deck; projectId: string }) {
  const { t } = useTranslation()
  const keep = useIdeasStore((state) => state.keep)
  const [card, setCard] = useState(() => Math.floor(Math.random() * DECKS[deck]))
  const [kept, setKept] = useState<number | null>(null)
  const text = t(`deck.${deck}.${card + 1}`)
  const title = t(`deck.title.${deck}`)

  async function save() {
    try {
      await trackSave(keep(crypto.randomUUID(), projectId, text))
      setKept(card)
      useToasts.getState().show(t('deck.saved'))
    } catch {
      useToasts.getState().show(t('deck.failed'))
    }
  }

  return (
    <section className="plot-card" aria-label={title}>
      <h2>{title}</h2>
      <p className="deck-text" aria-live="polite">
        {text}
      </p>
      <div className="plot-row">
        <button type="button" onClick={() => setCard((now) => another(DECKS[deck], now))}>
          {t('deck.draw')}
        </button>
        <button type="button" disabled={kept === card} onClick={() => void save()}>
          {t('deck.keep')}
        </button>
      </div>
    </section>
  )
}

export function PromptDeck({ projectId }: { projectId: string }) {
  return (
    <div className="plot-view">
      <DeckCard deck="writing" projectId={projectId} />
      <DeckCard deck="whatIf" projectId={projectId} />
    </div>
  )
}
