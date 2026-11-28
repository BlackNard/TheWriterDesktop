import { describe, expect, it } from 'vitest'
import type { ModuleId, WorkspaceLayout } from './types'
import { ValidationError } from './validation'
import {
  addModule,
  assignGroup,
  availableModules,
  createGroup,
  createLayout,
  deleteGroup,
  moveModule,
  normalizeLayout,
  removeModule,
  renameGroup,
  renameModule,
  requiredEntityTypeKeys,
  setHidden,
  visibleModules
} from './workspace'

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

const base = freeze<WorkspaceLayout>({
  version: 1,
  groups: [
    { id: 'g1', label: 'Writing' },
    { id: 'g2', label: 'World' }
  ],
  modules: [
    { moduleId: 'manuscript', groupId: 'g1', hidden: false, label: null },
    { moduleId: 'notes', groupId: 'g1', hidden: false, label: 'Scraps' },
    { moduleId: 'search', groupId: null, hidden: true, label: null },
    { moduleId: 'glossary', groupId: 'g2', hidden: false, label: null }
  ]
})

const fallback = freeze(createLayout(['dashboard']))

const ids = (layout: WorkspaceLayout) => layout.modules.map((entry) => entry.moduleId)

const entry = (layout: WorkspaceLayout, id: ModuleId) =>
  layout.modules.find((candidate) => candidate.moduleId === id)

describe('createLayout', () => {
  it('builds visible, ungrouped, unlabelled entries in order', () => {
    expect(createLayout(['notes', 'manuscript'])).toEqual({
      version: 1,
      groups: [],
      modules: [
        { moduleId: 'notes', groupId: null, hidden: false, label: null },
        { moduleId: 'manuscript', groupId: null, hidden: false, label: null }
      ]
    })
  })
})

describe('addModule', () => {
  it('appends a visible, ungrouped entry', () => {
    const next = addModule(base, 'tasks')
    expect(ids(next)).toEqual(['manuscript', 'notes', 'search', 'glossary', 'tasks'])
    expect(entry(next, 'tasks')).toEqual({
      moduleId: 'tasks',
      groupId: null,
      hidden: false,
      label: null
    })
  })

  it('changes nothing when the module is already there', () => {
    expect(addModule(base, 'notes')).toEqual(base)
    const once = addModule(base, 'tasks')
    expect(addModule(once, 'tasks')).toEqual(once)
  })

  it('throws a validation error for an unknown module', () => {
    expect(() => addModule(base, 'music' as ModuleId)).toThrow(ValidationError)
  })
})

describe('removeModule', () => {
  it('drops only that module', () => {
    expect(ids(removeModule(base, 'notes'))).toEqual(['manuscript', 'search', 'glossary'])
  })

  it('changes nothing when the module is absent', () => {
    expect(removeModule(base, 'tasks')).toEqual(base)
  })
})

describe('moveModule', () => {
  it('moves a module to the start', () => {
    expect(ids(moveModule(base, 'search', 0))).toEqual([
      'search',
      'manuscript',
      'notes',
      'glossary'
    ])
  })

  it('moves a module to the end', () => {
    expect(ids(moveModule(base, 'manuscript', 3))).toEqual([
      'notes',
      'search',
      'glossary',
      'manuscript'
    ])
  })

  it('keeps the entry intact', () => {
    expect(entry(moveModule(base, 'notes', 3), 'notes')).toEqual(entry(base, 'notes'))
  })

  it('clamps positions outside the list', () => {
    expect(ids(moveModule(base, 'notes', -5))[0]).toBe('notes')
    expect(ids(moveModule(base, 'notes', 99))[3]).toBe('notes')
  })

  it('changes nothing when the module is absent', () => {
    expect(moveModule(base, 'tasks', 0)).toEqual(base)
  })
})

describe('setHidden', () => {
  it('hides a module from the visible list but keeps it in the layout', () => {
    const next = setHidden(base, 'notes', true)
    expect(visibleModules(next).map((m) => m.moduleId)).toEqual(['manuscript', 'glossary'])
    expect(ids(next)).toEqual(ids(base))
    expect(entry(next, 'notes')?.hidden).toBe(true)
  })

  it('shows a hidden module again', () => {
    const next = setHidden(base, 'search', false)
    expect(visibleModules(next).map((m) => m.moduleId)).toEqual(ids(base))
  })
})

describe('renameModule', () => {
  it('trims the label', () => {
    expect(entry(renameModule(base, 'notes', '  Ideas '), 'notes')?.label).toBe('Ideas')
  })

  it.each(['   ', '', null])('clears the label for %j', (label) => {
    expect(entry(renameModule(base, 'notes', label), 'notes')?.label).toBeNull()
  })
})

describe('groups', () => {
  it('creates a group with the supplied id', () => {
    const { layout, groupId } = createGroup(base, 'Research', () => 'g3')
    expect(groupId).toBe('g3')
    expect(layout.groups).toEqual([...base.groups, { id: 'g3', label: 'Research' }])
    expect(layout.modules).toEqual(base.modules)
  })

  it('generates a distinct uuid for each group by default', () => {
    const first = createGroup(base, 'One')
    const second = createGroup(first.layout, 'Two')
    expect(first.groupId).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(second.groupId).not.toBe(first.groupId)
  })

  it('renames only the named group', () => {
    expect(renameGroup(base, 'g2', 'Places').groups).toEqual([
      { id: 'g1', label: 'Writing' },
      { id: 'g2', label: 'Places' }
    ])
  })

  it('ungroups the members of a deleted group', () => {
    const next = deleteGroup(base, 'g1')
    expect(next.groups).toEqual([{ id: 'g2', label: 'World' }])
    expect(next.modules.map((m) => m.groupId)).toEqual([null, null, null, 'g2'])
    expect(ids(next)).toEqual(ids(base))
  })

  it('assigns and clears a module group', () => {
    expect(entry(assignGroup(base, 'search', 'g2'), 'search')?.groupId).toBe('g2')
    expect(entry(assignGroup(base, 'notes', null), 'notes')?.groupId).toBeNull()
  })

  it('refuses to assign a group that does not exist', () => {
    expect(() => assignGroup(base, 'notes', 'missing')).toThrow(ValidationError)
  })
})

describe('availableModules', () => {
  it('excludes modules already present, hidden ones included', () => {
    const available = availableModules(base).map((m) => m.id)
    expect(available).toHaveLength(11)
    for (const id of ids(base)) expect(available).not.toContain(id)
    expect(available).toContain('tasks')
  })
})

describe('requiredEntityTypeKeys', () => {
  it('is the union over the modules present', () => {
    const layout = createLayout(['characters', 'locations', 'relationships'])
    expect([...requiredEntityTypeKeys(layout)].sort()).toEqual(['character', 'location', 'world'])
  })

  it('includes hidden modules', () => {
    const layout = setHidden(createLayout(['glossary']), 'glossary', true)
    expect(requiredEntityTypeKeys(layout)).toEqual(['term'])
  })
})

describe('immutability', () => {
  const operations: [string, (l: WorkspaceLayout) => WorkspaceLayout][] = [
    ['addModule', (l) => addModule(l, 'tasks')],
    ['addModule when present', (l) => addModule(l, 'notes')],
    ['removeModule', (l) => removeModule(l, 'notes')],
    ['moveModule', (l) => moveModule(l, 'glossary', 0)],
    ['moveModule when absent', (l) => moveModule(l, 'tasks', 0)],
    ['setHidden', (l) => setHidden(l, 'notes', true)],
    ['renameModule', (l) => renameModule(l, 'notes', 'Ideas')],
    ['createGroup', (l) => createGroup(l, 'New', () => 'g3').layout],
    ['renameGroup', (l) => renameGroup(l, 'g1', 'Draft')],
    ['deleteGroup', (l) => deleteGroup(l, 'g1')],
    ['assignGroup', (l) => assignGroup(l, 'search', 'g1')],
    ['normalizeLayout', (l) => normalizeLayout(l, fallback)],
    ['normalizeLayout fallback', (l) => normalizeLayout(null, l)]
  ]

  it.each(operations)('%s leaves its input alone and shares nothing with it', (_name, run) => {
    const before = structuredClone(base)
    const next = run(base)
    expect(base).toEqual(before)
    next.modules.forEach((m) => {
      m.label = 'mutated'
    })
    next.groups.forEach((g) => {
      g.label = 'mutated'
    })
    next.modules.pop()
    next.groups.pop()
    expect(base).toEqual(before)
  })

  it('returns visible entries a caller may change freely', () => {
    visibleModules(base)[0].label = 'mutated'
    expect(base.modules[0].label).toBeNull()
  })
})

describe('normalizeLayout', () => {
  const clean = (modules: unknown[], groups: unknown[] = []) =>
    normalizeLayout({ version: 1, groups, modules }, fallback)

  const raw = (moduleId: string, extra: object = {}) => ({
    moduleId,
    groupId: null,
    hidden: false,
    label: null,
    ...extra
  })

  it('accepts a valid layout unchanged', () => {
    expect(normalizeLayout(base, fallback)).toEqual(base)
  })

  it('keeps an empty workspace empty', () => {
    expect(clean([])).toEqual({ version: 1, groups: [], modules: [] })
  })

  it('drops unknown module ids', () => {
    expect(ids(clean([raw('music'), raw('notes'), raw('toString')]))).toEqual(['notes'])
  })

  it('keeps the first of duplicate modules', () => {
    const next = clean([raw('notes', { label: 'First' }), raw('notes', { label: 'Second' })])
    expect(next.modules).toEqual([raw('notes', { label: 'First' })])
  })

  it('nulls a groupId that has no group', () => {
    const next = clean(
      [raw('notes', { groupId: 'gone' }), raw('search', { groupId: 7 })],
      [{ id: 'g1', label: 'Writing' }]
    )
    expect(next.modules.map((m) => m.groupId)).toEqual([null, null])
  })

  it('drops malformed module entries', () => {
    const next = clean([
      null,
      undefined,
      42,
      'notes',
      [],
      {},
      { moduleId: 3 },
      { hidden: true },
      raw('search')
    ])
    expect(ids(next)).toEqual(['search'])
  })

  it('defaults a missing or non-boolean hidden to false', () => {
    const next = clean([{ moduleId: 'notes' }, raw('search', { hidden: 'yes' })])
    expect(next.modules.map((m) => m.hidden)).toEqual([false, false])
  })

  it('nulls a non-string label and fills missing properties', () => {
    const next = clean([raw('notes', { label: 12 }), { moduleId: 'search' }])
    expect(next.modules).toEqual([raw('notes'), raw('search')])
  })

  it('drops malformed groups', () => {
    const next = clean(
      [raw('notes', { groupId: 'bad' })],
      [
        null,
        'g',
        [],
        {},
        { label: 'No id' },
        { id: '', label: 'Empty id' },
        { id: 5, label: 'Number id' },
        { id: 'bad' },
        { id: 'worse', label: 9 },
        { id: 'ok', label: 'Kept' }
      ]
    )
    expect(next.groups).toEqual([{ id: 'ok', label: 'Kept' }])
    expect(next.modules[0].groupId).toBeNull()
  })

  it('keeps the first of duplicate group ids', () => {
    const next = clean(
      [raw('notes', { groupId: 'g1' })],
      [
        { id: 'g1', label: 'First' },
        { id: 'g1', label: 'Second' }
      ]
    )
    expect(next.groups).toEqual([{ id: 'g1', label: 'First' }])
    expect(next.modules[0].groupId).toBe('g1')
  })

  it('strips unknown properties', () => {
    const next = normalizeLayout(
      {
        version: 1,
        extra: true,
        groups: [{ id: 'g1', label: 'G', color: 'red' }],
        modules: [raw('notes', { pinned: true })]
      },
      fallback
    )
    expect(next).toEqual({
      version: 1,
      groups: [{ id: 'g1', label: 'G' }],
      modules: [raw('notes')]
    })
  })

  it.each([undefined, null, {}, 'g1', 7])('treats groups of %j as no groups', (groups) => {
    const next = normalizeLayout({ version: 1, groups, modules: [raw('notes')] }, base)
    expect(next).toEqual({ version: 1, groups: [], modules: [raw('notes')] })
  })

  it.each([
    [null],
    [undefined],
    ['layout'],
    [42],
    [true],
    [[]],
    [{}],
    [{ version: 2, groups: [], modules: [] }],
    [{ version: '1', groups: [], modules: [] }],
    [{ version: 1 }],
    [{ version: 1, groups: [], modules: 'notes' }]
  ])('returns the fallback for %j', (value) => {
    expect(normalizeLayout(value, fallback)).toEqual(fallback)
  })
})
