import { getModule } from '@shared/modules'
import type { LayoutGroup, ModuleEntry, WorkspaceLayout } from '@shared/types'
import {
  assignGroup,
  availableModules,
  createGroup,
  deleteGroup,
  moveModule,
  removeModule,
  renameGroup,
  renameModule,
  setHidden
} from '@shared/workspace'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ActionButton } from '../components/ActionButton'
import { Icon } from '../components/Icon'
import { useRefocus } from '../components/useRefocus'
import { useSingleFlight } from '../components/useSingleFlight'
import { moduleLabel } from '../modules/label'
import { useWorkspaceStore } from '../state/workspaceStore'

const MAX_NAME_LENGTH = 200

function NameField(props: {
  label: string
  value: string
  placeholder?: string
  onCommit(name: string): void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft === null) return
    setDraft(null)
    const name = draft.trim()
    if (name !== props.value) props.onCommit(name)
  }

  return (
    <form
      className="name-field"
      onSubmit={(event) => {
        event.preventDefault()
        commit()
      }}
    >
      <input
        type="text"
        dir="auto"
        maxLength={MAX_NAME_LENGTH}
        aria-label={props.label}
        placeholder={props.placeholder}
        value={draft ?? props.value}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
      />
    </form>
  )
}

function useLayoutChange() {
  const apply = useWorkspaceStore((state) => state.apply)
  return (change: (layout: WorkspaceLayout) => WorkspaceLayout) => {
    apply(change).catch(() => undefined)
  }
}

function ModuleRow(props: {
  entry: ModuleEntry
  groups: LayoutGroup[]
  first: boolean
  last: boolean
}) {
  const { t } = useTranslation()
  const apply = useWorkspaceStore((state) => state.apply)
  const change = useLayoutChange()
  const assignment = useSingleFlight()
  const select = useRef<HTMLSelectElement>(null)
  const refocus = useRefocus(assignment.busy, select)
  const { entry } = props
  const id = entry.moduleId
  const name = moduleLabel(entry, t)

  function move(step: 1 | -1) {
    return apply((layout) => {
      const index = layout.modules.findIndex((candidate) => candidate.moduleId === id)
      return moveModule(layout, id, index + step)
    })
  }

  return (
    <li className="customize-row">
      <Icon name={getModule(id).icon} size={18} />
      <NameField
        label={t('customize.nameFor', { name })}
        value={entry.label ?? ''}
        placeholder={t(getModule(id).titleKey)}
        onCommit={(label) => change((layout) => renameModule(layout, id, label))}
      />
      <select
        ref={select}
        aria-label={t('customize.groupFor', { name })}
        value={entry.groupId ?? ''}
        disabled={assignment.busy}
        onChange={(event) => {
          const groupId = event.target.value || null
          refocus()
          void assignment.run(() => apply((layout) => assignGroup(layout, id, groupId)))
        }}
      >
        <option value="">{t('customize.noGroup')}</option>
        {props.groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.label}
          </option>
        ))}
      </select>
      <div className="row-actions">
        <ActionButton
          label={t('customize.moveUp', { name })}
          disabled={props.first}
          action={() => move(-1)}
        >
          <Icon name="arrow-up" size={16} />
        </ActionButton>
        <ActionButton
          label={t('customize.moveDown', { name })}
          disabled={props.last}
          action={() => move(1)}
        >
          <Icon name="arrow-down" size={16} />
        </ActionButton>
        <ActionButton
          label={t(entry.hidden ? 'customize.show' : 'customize.hide', { name })}
          action={() => apply((layout) => setHidden(layout, id, !entry.hidden))}
        >
          <Icon name={entry.hidden ? 'eye-off' : 'eye'} size={16} />
        </ActionButton>
        <ActionButton
          label={t('customize.remove', { name })}
          action={() => apply((layout) => removeModule(layout, id))}
        >
          <Icon name="trash-2" size={16} />
        </ActionButton>
      </div>
    </li>
  )
}

function AddModules(props: { layout: WorkspaceLayout }) {
  const { t } = useTranslation()
  const enableModule = useWorkspaceStore((state) => state.enableModule)
  const headingId = useId()
  const available = availableModules(props.layout)
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId}>{t('customize.addHeading')}</h3>
      {available.length === 0 && <p className="muted">{t('customize.nothingToAdd')}</p>}
      <ul className="chips">
        {available.map((module) => (
          <li key={module.id}>
            <ActionButton action={() => enableModule(module.id)}>
              <Icon name="plus" size={16} />
              {t('customize.add', { name: t(module.titleKey) })}
            </ActionButton>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Groups(props: { groups: LayoutGroup[] }) {
  const { t } = useTranslation()
  const apply = useWorkspaceStore((state) => state.apply)
  const change = useLayoutChange()
  const creation = useSingleFlight()
  const [name, setName] = useState('')
  const headingId = useId()

  function submit(event: FormEvent) {
    event.preventDefault()
    const label = name.trim()
    if (!label) return
    const id = crypto.randomUUID()
    void creation.run(async () => {
      await apply((layout) => createGroup(layout, label, () => id).layout)
      setName('')
    })
  }

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId}>{t('customize.groupsHeading')}</h3>
      {props.groups.length === 0 && <p className="muted">{t('customize.noGroups')}</p>}
      <ul className="rows">
        {props.groups.map((group) => (
          <li key={group.id} className="customize-row">
            <NameField
              label={t('customize.groupName', { name: group.label })}
              value={group.label}
              onCommit={(label) => {
                if (label) change((layout) => renameGroup(layout, group.id, label))
              }}
            />
            <ActionButton
              label={t('customize.deleteGroup', { name: group.label })}
              action={() => apply((layout) => deleteGroup(layout, group.id))}
            >
              <Icon name="trash-2" size={16} />
            </ActionButton>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={submit}>
        <input
          type="text"
          dir="auto"
          maxLength={MAX_NAME_LENGTH}
          aria-label={t('customize.newGroup')}
          placeholder={t('customize.newGroup')}
          value={name}
          readOnly={creation.busy}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={creation.busy}>
          {t('customize.createGroup')}
        </button>
      </form>
    </section>
  )
}

export function CustomizePanel(props: { layout: WorkspaceLayout }) {
  const { t } = useTranslation()
  const headingId = useId()
  const { modules, groups } = props.layout
  return (
    <section className="panel" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('customize.heading')}</h2>
      <h3>{t('customize.modulesHeading')}</h3>
      <ul className="rows">
        {modules.map((entry, index) => (
          <ModuleRow
            key={entry.moduleId}
            entry={entry}
            groups={groups}
            first={index === 0}
            last={index === modules.length - 1}
          />
        ))}
      </ul>
      <AddModules layout={props.layout} />
      <Groups groups={groups} />
    </section>
  )
}
