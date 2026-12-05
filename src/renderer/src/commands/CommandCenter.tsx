import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NewProjectDialog } from '../components/NewProjectDialog'
import { CaptureBox } from '../ideas/CaptureBox'
import { newDraft } from '../ideas/useIdeaDraft'
import { useCommands } from '../state/commandStore'
import { useToasts } from '../state/toasts'
import { Palette } from './Palette'
import { shortcutFor, type Shortcut } from './shortcuts'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useActions } from './useActions'

function Capture({ projectId, onClose }: { projectId: string | null; onClose(): void }) {
  const idea = useCommands((state) => state.idea)
  const [initial] = useState(() => idea ?? newDraft(projectId))
  const [existing] = useState(() => idea !== null)
  return <CaptureBox initial={initial} existing={existing} onClose={onClose} />
}

export function CommandCenter() {
  const { t } = useTranslation()
  const open = useCommands((state) => state.open)
  const show = useCommands((state) => state.show)
  const close = useCommands((state) => state.close)
  const { projectId, base, pages, has, go, add } = useActions()
  const act = useRef<(shortcut: Shortcut) => void>(() => undefined)

  function perform(shortcut: Shortcut) {
    if (shortcut.name === 'palette' || shortcut.name === 'help') show(shortcut.name)
    else if (shortcut.name === 'capture') show('capture')
    else if (shortcut.name === 'library') go('/')
    else if (shortcut.name === 'settings') go('/settings')
    else if (shortcut.name === 'page') {
      const page = pages[shortcut.index]
      if (page) go(`${base}/${page.moduleId}`)
    } else if (!projectId) show('newProject')
    else if (has('manuscript')) {
      void add('chapter').catch(() => void useToasts.getState().show(t('palette.failed')))
    }
  }

  useEffect(() => {
    act.current = perform
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = shortcutFor(event)
      if (!shortcut) return
      if (document.querySelector('[data-dialog]')) {
        const commands = useCommands.getState()
        if (shortcut.name === 'palette' && commands.open === 'palette') {
          event.preventDefault()
          commands.close()
        }
        return
      }
      event.preventDefault()
      event.stopPropagation()
      act.current(shortcut)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <>
      {open === 'palette' && <Palette onClose={close} />}
      {open === 'help' && <ShortcutsDialog onClose={close} />}
      {open === 'capture' && <Capture projectId={projectId ?? null} onClose={close} />}
      {open === 'newProject' && (
        <NewProjectDialog
          onCreated={(project) => {
            close()
            go(`/project/${project.id}`)
          }}
          onCancel={close}
        />
      )}
    </>
  )
}
