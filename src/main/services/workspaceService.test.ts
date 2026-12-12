import { getBlueprint } from '@shared/blueprints'
import { BUILT_IN_TEMPLATES } from '@shared/templates'
import type { WorkspaceLayout } from '@shared/types'
import { ValidationError } from '@shared/validation'
import { createLayout } from '@shared/workspace'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { NotFoundError } from './errors'
import { ProjectService } from './projectService'
import { WorkspaceService } from './workspaceService'

let db: Db
let dispose: () => void
let projects: ProjectService
let workspace: WorkspaceService

beforeEach(async () => {
  ;({ db, dispose } = await createTestDatabase())
  projects = new ProjectService(db)
  workspace = new WorkspaceService(db)
})

afterEach(() => dispose())

const custom: WorkspaceLayout = {
  version: 1,
  groups: [
    { id: 'g-world', label: 'عالم 🌍' },
    { id: 'g-writing', label: 'Writing' }
  ],
  modules: [
    { moduleId: 'bible', groupId: 'g-world', hidden: false, label: 'مسرد' },
    { moduleId: 'manuscript', groupId: 'g-writing', hidden: false, label: null },
    { moduleId: 'plot', groupId: null, hidden: true, label: null },
    { moduleId: 'ideas', groupId: 'g-world', hidden: true, label: 'Places' }
  ]
}

function newProject(blueprintId: 'novel' | 'blank' = 'blank'): string {
  return projects.create({ title: 'Project', blueprintId }).id
}

function entityTypeKeys(projectId: string): string[] {
  return db
    .all<{ key: string }>('SELECT key FROM entity_types WHERE project_id = ? ORDER BY key', projectId)
    .map((row) => row.key)
}

function workspaceRow(projectId: string): { layout: string; updated_at: string } | undefined {
  const row = db.get<{ layout: string; updated_at: string }>(
    'SELECT layout, updated_at FROM workspaces WHERE project_id = ?',
    projectId
  )
  return row && { ...row }
}

function writeRawLayout(projectId: string, layout: string): void {
  db.run('UPDATE workspaces SET layout = ? WHERE project_id = ?', layout, projectId)
}

function insertRawTemplate(id: string, layout: string): void {
  db.run(
    'INSERT INTO layout_templates (id, name, layout, created_at) VALUES (?, ?, ?, ?)',
    id,
    id,
    layout,
    '2026-11-28T00:00:00.000Z'
  )
}

function userTemplateNames(): string[] {
  return workspace
    .listTemplates()
    .filter((template) => !template.builtIn)
    .map((template) => template.name)
}

function moduleIds(layout: WorkspaceLayout): string[] {
  return layout.modules.map((entry) => entry.moduleId)
}

describe('WorkspaceService unknown project', () => {
  it.each<[string, () => unknown]>([
    ['get', () => workspace.get('missing')],
    ['save', () => workspace.save('missing', createLayout(['ideas']))],
    ['enableModule', () => workspace.enableModule('missing', 'ideas')],
    ['saveTemplate', () => workspace.saveTemplate('missing', 'Mine')],
    ['applyTemplate', () => workspace.applyTemplate('missing', 'builtin-blank')]
  ])('makes %s throw NotFoundError and writes nothing', (_method, call) => {
    expect(call).toThrow(NotFoundError)
    expect(db.all('SELECT * FROM workspaces')).toEqual([])
    expect(db.all('SELECT * FROM entity_types')).toEqual([])
    expect(db.all('SELECT * FROM layout_templates')).toEqual([])
  })
})

describe('WorkspaceService ids that are not text', () => {
  const calls: [string, 'project' | 'template', (id: string, projectId: string) => unknown][] = [
    ['get', 'project', (id) => workspace.get(id)],
    ['save', 'project', (id) => workspace.save(id, createLayout(['ideas']))],
    ['enableModule', 'project', (id) => workspace.enableModule(id, 'bible')],
    ['saveTemplate', 'project', (id) => workspace.saveTemplate(id, 'Another')],
    ['applyTemplate for the project', 'project', (id) => workspace.applyTemplate(id, 'builtin-blank')],
    [
      'applyTemplate for the template',
      'template',
      (id, projectId) => workspace.applyTemplate(projectId, id)
    ],
    ['deleteTemplate', 'template', (id) => workspace.deleteTemplate(id)]
  ]

  function snapshot(): unknown[] {
    return ['workspaces', 'entity_types', 'layout_templates'].map((table) =>
      db.all(`SELECT * FROM ${table} ORDER BY rowid`)
    )
  }

  describe.each(calls)('%s', (_method, kind, call) => {
    it.each(NON_STRING_IDS)('throws NotFoundError for %s and changes nothing', (_label, build) => {
      const projectId = newProject()
      workspace.save(projectId, custom)
      const template = workspace.saveTemplate(projectId, 'Mine')
      const before = snapshot()
      const existing = kind === 'project' ? projectId : template.id

      expect(() => call(build(existing) as string, projectId)).toThrow(NotFoundError)
      expect(snapshot()).toEqual(before)
    })
  })

  it.each(NON_STRING_IDS)('treats %s built from a built-in template id as unknown', (_label, build) => {
    const id = build('builtin-blank') as string
    const projectId = newProject()

    expect(() => workspace.deleteTemplate(id)).toThrow(NotFoundError)
    expect(() => workspace.applyTemplate(projectId, id)).toThrow(NotFoundError)
  })
})

describe('WorkspaceService get', () => {
  it('returns the stored layout', () => {
    const id = newProject()
    writeRawLayout(id, JSON.stringify(custom))

    expect(workspace.get(id)).toEqual(custom)
  })

  it.each<[string, string]>([
    ['corrupt JSON', '{"version":1,'],
    ['JSON that is not a layout', '"layout"'],
    ['a layout of another version', JSON.stringify({ ...custom, version: 2 })]
  ])('returns the blueprint default for %s', (_label, raw) => {
    for (const blueprintId of ['novel', 'blank'] as const) {
      const id = newProject(blueprintId)
      writeRawLayout(id, raw)

      expect(workspace.get(id)).toEqual(getBlueprint(blueprintId).layout)
    }
  })

  it('returns the blueprint default when the workspace row is missing', () => {
    const id = newProject('novel')
    db.run('DELETE FROM workspaces WHERE project_id = ?', id)

    expect(workspace.get(id)).toEqual(getBlueprint('novel').layout)
  })

  it('cleans a stored layout', () => {
    const id = newProject()
    writeRawLayout(
      id,
      JSON.stringify({ version: 1, groups: [], modules: [{ moduleId: 'retired' }, { moduleId: 'ideas' }] })
    )

    expect(workspace.get(id)).toEqual(createLayout(['ideas']))
  })
})

describe('WorkspaceService enableModule', () => {
  it('adds the module and installs its entity type', () => {
    const id = newProject()

    const layout = workspace.enableModule(id, 'bible')

    expect(layout).toEqual(
      createLayout(['manuscript', 'ideas', 'bible'])
    )
    expect(workspace.get(id)).toEqual(layout)
    expect(entityTypeKeys(id)).toEqual(['character', 'location', 'term', 'world'])
  })

  it('installs every entity type the module requires', () => {
    const id = newProject()

    workspace.enableModule(id, 'plot')

    expect(entityTypeKeys(id)).toEqual(['event'])
  })

  it('changes nothing the second time', () => {
    const id = newProject()
    const timed = new WorkspaceService(db, { now: () => new Date('2026-11-01T00:00:00.000Z') })
    const first = timed.enableModule(id, 'bible')
    const row = workspaceRow(id)
    const later = new WorkspaceService(db, { now: () => new Date('2026-11-09T00:00:00.000Z') })

    expect(later.enableModule(id, 'bible')).toEqual(first)
    expect(workspaceRow(id)).toEqual(row)
    expect(entityTypeKeys(id)).toEqual(['character', 'location', 'term', 'world'])
  })

  it('installs a missing entity type for a module that is already present', () => {
    const id = newProject('novel')
    db.run('DELETE FROM entity_types WHERE project_id = ? AND key = ?', id, 'term')

    workspace.enableModule(id, 'bible')

    expect(entityTypeKeys(id)).toEqual(['character', 'event', 'location', 'term', 'world'])
  })

  it('keeps an entity type the project already has', () => {
    const id = newProject('novel')
    db.run('UPDATE entity_types SET icon = ? WHERE project_id = ? AND key = ?', 'star', id, 'character')
    workspace.save(id, createLayout(['ideas']))

    workspace.enableModule(id, 'bible')

    expect(
      db.get('SELECT icon FROM entity_types WHERE project_id = ? AND key = ?', id, 'character')
    ).toEqual({ icon: 'star' })
  })

  it.each<[string, unknown]>([
    ['an unknown module', 'poetry'],
    ['a missing module', undefined],
    ['a module that is not text', { toString: null, valueOf: null }]
  ])('rejects %s and changes nothing', (_label, moduleId) => {
    const id = newProject()
    const row = workspaceRow(id)

    expect(() => workspace.enableModule(id, moduleId)).toThrow(ValidationError)
    expect(workspaceRow(id)).toEqual(row)
    expect(entityTypeKeys(id)).toEqual([])
  })
})

describe('WorkspaceService stored layouts from the first design', () => {
  const legacy = JSON.stringify({
    version: 1,
    groups: [{ id: 'g1', label: 'Writing' }],
    modules: [
      { moduleId: 'search', groupId: null, hidden: false, label: null },
      { moduleId: 'notes', groupId: 'g1', hidden: true, label: 'Scraps' },
      { moduleId: 'manuscript', groupId: 'g1', hidden: false, label: 'Book' },
      { moduleId: 'dashboard', groupId: null, hidden: false, label: null }
    ]
  })

  it('converts the layout when it is read, keeping names, groups and hidden state', () => {
    const id = newProject()
    writeRawLayout(id, legacy)

    const layout = workspace.get(id)

    expect(moduleIds(layout)).toEqual(['ideas', 'manuscript', 'bible', 'plot', 'notebook'])
    expect(layout.modules[0]).toEqual({ moduleId: 'ideas', groupId: 'g1', hidden: true, label: 'Scraps' })
    expect(layout.modules[1]).toMatchObject({ groupId: 'g1', label: 'Book' })
    expect(layout.groups).toEqual([{ id: 'g1', label: 'Writing' }])
  })

  it('converts a saved template the same way', () => {
    insertRawTemplate('old', legacy)

    const template = workspace.listTemplates().find((entry) => entry.id === 'old')

    expect(moduleIds(template!.layout)).toEqual(['ideas', 'manuscript', 'bible', 'plot', 'notebook'])
  })

  it('stores the converted layout once the owner changes anything', () => {
    const id = newProject()
    writeRawLayout(id, legacy)

    workspace.save(id, workspace.get(id))

    expect(moduleIds(JSON.parse(workspaceRow(id)!.layout))).toEqual(['ideas', 'manuscript', 'bible', 'plot', 'notebook'])
  })
})

describe('WorkspaceService save', () => {
  it('stores the layout with the time of the change', () => {
    const id = newProject()
    const timed = new WorkspaceService(db, { now: () => new Date('2026-11-28T09:00:00.000Z') })

    expect(timed.save(id, custom)).toEqual(custom)
    expect(workspaceRow(id)).toEqual({
      layout: JSON.stringify(custom),
      updated_at: '2026-11-28T09:00:00.000Z'
    })
  })

  it('returns and persists a cleaned layout', () => {
    const id = newProject()
    const dirty = {
      version: 1,
      groups: [],
      modules: [
        { moduleId: 'ideas', groupId: null, hidden: false, label: 'Kept' },
        { moduleId: 'poetry', groupId: null, hidden: false, label: null },
        { moduleId: 'ideas', groupId: null, hidden: true, label: 'Duplicate' }
      ]
    }
    const cleaned = {
      version: 1,
      groups: [],
      modules: [{ moduleId: 'ideas', groupId: null, hidden: false, label: 'Kept' }]
    }

    expect(workspace.save(id, dirty)).toEqual(cleaned)
    expect(JSON.parse(workspaceRow(id)!.layout)).toEqual(cleaned)
  })

  it('installs the entity types the layout requires', () => {
    const id = newProject()

    workspace.save(id, custom)

    expect(entityTypeKeys(id)).toEqual(['character', 'event', 'location', 'term', 'world'])
  })

  it('restores a missing workspace row', () => {
    const id = newProject()
    db.run('DELETE FROM workspaces WHERE project_id = ?', id)

    workspace.save(id, custom)

    expect(workspace.get(id)).toEqual(custom)
  })

  it('accepts a layout without any module', () => {
    const id = newProject('novel')
    const empty = createLayout([])

    expect(workspace.save(id, empty)).toEqual(empty)
    expect(workspace.get(id)).toEqual(empty)
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['text', JSON.stringify(custom)],
    ['a list', custom.modules],
    ['an empty object', {}],
    ['another version', { ...custom, version: 2 }],
    ['a text version', { ...custom, version: '1' }],
    ['missing groups', { version: 1, modules: [] }],
    ['groups that are not a list', { ...custom, groups: {} }],
    ['missing modules', { version: 1, groups: [] }],
    ['modules that are not a list', { ...custom, modules: 'ideas' }],
    ['a list carrying the layout fields', Object.assign([], custom)],
    ['modules given as bare ids', { version: 1, groups: [], modules: ['manuscript', 'ideas'] }],
    ['modules keyed by the wrong name', { version: 1, groups: [], modules: [{ id: 'ideas' }] }],
    ['a module id that is not text', { version: 1, groups: [], modules: [{ moduleId: 3 }] }],
    ['one bad module among good ones', { ...custom, modules: [...custom.modules, null] }],
    ['a module that is a list', { ...custom, modules: [Object.assign([], { moduleId: 'ideas' })] }],
    ['modules with holes', { ...custom, modules: new Array(2) }],
    ['groups given as bare labels', { ...custom, groups: ['Writing'] }],
    ['one bad group among good ones', { ...custom, groups: [...custom.groups, null] }],
    ['a group without a label', { ...custom, groups: [{ id: 'g' }] }],
    ['a group without an id', { ...custom, groups: [{ label: 'Writing' }] }],
    ['a group id that is not text', { ...custom, groups: [{ id: 1, label: 'Writing' }] }],
    ['a group label that is not text', { ...custom, groups: [{ id: 'g', label: null }] }],
    ['a group that is a list', { ...custom, groups: [Object.assign([], { id: 'g', label: 'x' })] }],
    ['groups with holes', { ...custom, groups: new Array(1) }]
  ])('rejects %s and writes nothing', (_label, payload) => {
    const id = newProject()
    workspace.save(id, custom)
    const row = workspaceRow(id)
    const keys = entityTypeKeys(id)

    expect(() => workspace.save(id, payload)).toThrow(ValidationError)
    expect(workspaceRow(id)).toEqual(row)
    expect(entityTypeKeys(id)).toEqual(keys)
  })
})

describe('WorkspaceService atomic writes', () => {
  it.each<[string, (id: string) => unknown]>([
    ['enableModule', (id) => workspace.enableModule(id, 'bible')],
    ['save', (id) => workspace.save(id, createLayout(['bible']))],
    ['applyTemplate', (id) => workspace.applyTemplate(id, 'builtin-full-novel')]
  ])('keeps the old workspace when %s cannot install an entity type', (_method, call) => {
    const id = newProject()
    const row = workspaceRow(id)
    failInsertsInto(db, 'entity_types')

    expect(() => call(id)).toThrow('forced failure')
    expect(workspaceRow(id)).toEqual(row)
    expect(entityTypeKeys(id)).toEqual([])
  })
})

describe('WorkspaceService templates', () => {
  it('lists the built-in templates first, then user templates by creation time', () => {
    const id = newProject()
    const at = (time: string) => new WorkspaceService(db, { now: () => new Date(time) })
    at('2026-11-02T00:00:00.000Z').saveTemplate(id, 'later')
    at('2026-11-01T00:00:00.000Z').saveTemplate(id, 'earlier')

    const templates = workspace.listTemplates()

    expect(templates.slice(0, 3)).toEqual(BUILT_IN_TEMPLATES)
    expect(templates.slice(3).map((template) => template.name)).toEqual(['earlier', 'later'])
  })

  it('returns built-in templates that can be changed without affecting the originals', () => {
    workspace.listTemplates()[0].layout.modules.length = 0

    expect(workspace.listTemplates()[0].layout.modules).toHaveLength(5)
  })

  it('saves the current layout under a trimmed name', () => {
    const id = newProject()
    workspace.save(id, custom)
    const named = new WorkspaceService(db, { newId: () => 'template-1' })

    const saved = named.saveTemplate(id, '  قالبي  ')

    expect(saved).toStrictEqual({ id: 'template-1', name: 'قالبي', builtIn: false, layout: custom })
    expect(workspace.listTemplates().at(-1)).toStrictEqual(saved)
  })

  it.each<[string, unknown]>([
    ['a blank name', '  '],
    ['a name that is not text', 5],
    ['a name that is too long', 'x'.repeat(201)]
  ])('rejects %s and stores nothing', (_label, name) => {
    const id = newProject()

    expect(() => workspace.saveTemplate(id, name)).toThrow(ValidationError)
    expect(userTemplateNames()).toEqual([])
  })

  it('reproduces a saved layout exactly on another project and installs its entity types', () => {
    const source = newProject()
    const target = newProject()
    workspace.save(source, custom)
    const template = workspace.saveTemplate(source, 'Mine')

    const applied = workspace.applyTemplate(target, template.id)

    expect(applied).toStrictEqual(custom)
    expect(workspace.get(target)).toStrictEqual(custom)
    expect(entityTypeKeys(target)).toEqual(['character', 'event', 'location', 'term', 'world'])
  })

  it('applies a built-in template', () => {
    const id = newProject()

    const applied = workspace.applyTemplate(id, 'builtin-full-novel')

    expect(applied).toEqual(getBlueprint('novel').layout)
    expect(workspace.get(id)).toEqual(applied)
    expect(entityTypeKeys(id)).toEqual(['character', 'event', 'location', 'term', 'world'])
  })

  it('keeps entity types when a smaller template is applied', () => {
    const id = newProject('novel')

    workspace.applyTemplate(id, 'builtin-minimal-writing')

    expect(moduleIds(workspace.get(id))).toEqual(['manuscript'])
    expect(entityTypeKeys(id)).toHaveLength(5)
  })

  it('throws NotFoundError for an unknown template and changes nothing', () => {
    const id = newProject()
    const row = workspaceRow(id)

    expect(() => workspace.applyTemplate(id, 'missing')).toThrow(NotFoundError)
    expect(workspaceRow(id)).toEqual(row)
  })

  it.each<[string, string]>([
    ['corrupt JSON', '{"version":1,'],
    ['a value that is not a layout', 'null'],
    ['another version', JSON.stringify({ ...custom, version: 2 })],
    ['groups that are not a list', JSON.stringify({ ...custom, groups: null })],
    ['modules that are not a list', JSON.stringify({ ...custom, modules: {} })],
    ['modules given as bare ids', JSON.stringify({ ...custom, modules: ['manuscript', 'ideas'] })],
    ['modules keyed by the wrong name', JSON.stringify({ ...custom, modules: [{ id: 'ideas' }] })],
    ['a group without a label', JSON.stringify({ ...custom, groups: [{ id: 'g' }] })]
  ])('skips a stored template with %s and refuses to apply it', (_label, raw) => {
    const id = newProject()
    const row = workspaceRow(id)
    insertRawTemplate('broken', raw)
    workspace.saveTemplate(id, 'good')

    expect(userTemplateNames()).toEqual(['good'])
    expect(() => workspace.applyTemplate(id, 'broken')).toThrow(NotFoundError)
    expect(workspaceRow(id)).toEqual(row)
  })

  it('cleans a stored template that has unknown modules', () => {
    const id = newProject()
    insertRawTemplate(
      'old',
      JSON.stringify({ version: 1, groups: [], modules: [{ moduleId: 'retired' }, { moduleId: 'ideas' }] })
    )

    expect(workspace.listTemplates().at(-1)!.layout).toEqual(createLayout(['ideas']))
    expect(workspace.applyTemplate(id, 'old')).toEqual(createLayout(['ideas']))
  })

  it.each(BUILT_IN_TEMPLATES.map((template) => template.id))('refuses to delete %s', (templateId) => {
    expect(() => workspace.deleteTemplate(templateId)).toThrow(ValidationError)
    expect(workspace.listTemplates()).toEqual(BUILT_IN_TEMPLATES)
  })

  it('deletes only the chosen user template', () => {
    const id = newProject()
    const gone = workspace.saveTemplate(id, 'gone')
    workspace.saveTemplate(id, 'kept')

    workspace.deleteTemplate(gone.id)

    expect(userTemplateNames()).toEqual(['kept'])
  })

  it('throws NotFoundError when deleting an unknown template', () => {
    expect(() => workspace.deleteTemplate('missing')).toThrow(NotFoundError)
  })

  it('keeps user templates after deleting the project they came from', () => {
    const source = newProject()
    workspace.save(source, custom)
    const template = workspace.saveTemplate(source, 'Survivor')

    projects.delete(source)

    expect(workspace.listTemplates().at(-1)).toEqual(template)
    expect(workspace.applyTemplate(newProject(), template.id)).toEqual(custom)
  })
})
