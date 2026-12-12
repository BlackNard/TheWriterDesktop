import { describe, expect, it } from 'vitest'
import { BLUEPRINTS, getBlueprint } from './blueprints'
import { ENTITY_TYPES } from './entityTypes'
import { DEFAULT_MODULE_IDS, getModule, MODULES } from './modules'
import { BUILT_IN_TEMPLATES } from './templates'
import type { BlueprintId, ModuleId, WorkspaceLayout } from './types'
import { ValidationError } from './validation'
import { normalizeLayout, removeModule } from './workspace'

const EMPTY: WorkspaceLayout = { version: 1, groups: [], modules: [] }

const moduleIds = (layout: WorkspaceLayout) => layout.modules.map((entry) => entry.moduleId)

describe('MODULES', () => {
  it('lists the six sections in menu order', () => {
    expect(MODULES.map((m) => m.id)).toEqual(['manuscript', 'bible', 'plot', 'ideas', 'notebook', 'goals'])
  })

  it('opens with every section except the writing goals', () => {
    expect(DEFAULT_MODULE_IDS).toEqual(['manuscript', 'bible', 'plot', 'ideas', 'notebook'])
  })

  it('has unique ids and translated titles', () => {
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length)
    for (const module of MODULES) expect(module.titleKey).toBe(`module.${module.id}.title`)
  })

  it('declares the entity types each section needs', () => {
    const required = Object.fromEntries(MODULES.map((m) => [m.id, m.requiredEntityTypeKeys]))
    expect(required).toEqual({
      manuscript: [],
      bible: ['character', 'world', 'location', 'term'],
      plot: ['event'],
      ideas: [],
      notebook: [],
      goals: []
    })
  })

  it('only asks for entity types that exist', () => {
    const known = new Set(ENTITY_TYPES.map((type) => type.key))
    for (const module of MODULES) {
      for (const key of module.requiredEntityTypeKeys) expect(known.has(key), key).toBe(true)
    }
  })

  it('looks a section up by id and refuses an unknown one', () => {
    expect(getModule('plot').icon).toBe('milestone')
    expect(() => getModule('music' as ModuleId)).toThrow(ValidationError)
  })

  it('is frozen against accidental changes', () => {
    expect(Object.isFrozen(MODULES)).toBe(true)
    expect(Object.isFrozen(MODULES[0])).toBe(true)
  })
})

describe('BLUEPRINTS', () => {
  it('offers novel and blank', () => {
    expect(BLUEPRINTS.map((b) => b.id)).toEqual(['novel', 'blank'])
  })

  it('opens a novel with the default sections and every entity type', () => {
    const novel = getBlueprint('novel')
    expect(moduleIds(novel.layout)).toEqual([...DEFAULT_MODULE_IDS])
    expect(novel.entityTypeKeys).toEqual(ENTITY_TYPES.map((type) => type.key))
  })

  it('opens a blank project with the manuscript and ideas', () => {
    const blank = getBlueprint('blank')
    expect(moduleIds(blank.layout)).toEqual(['manuscript', 'ideas'])
    expect(blank.entityTypeKeys).toEqual([])
  })

  it('shows every section as visible and ungrouped', () => {
    for (const blueprint of BLUEPRINTS) {
      expect(blueprint.layout.groups).toEqual([])
      for (const entry of blueprint.layout.modules) {
        expect(entry).toMatchObject({ groupId: null, hidden: false, label: null })
      }
    }
  })

  it('hands out copies, so callers cannot change a blueprint', () => {
    const first = getBlueprint('novel')
    first.layout = removeModule(first.layout, 'manuscript')
    first.entityTypeKeys.pop()
    expect(moduleIds(getBlueprint('novel').layout)).toContain('manuscript')
    expect(getBlueprint('novel').entityTypeKeys).toHaveLength(ENTITY_TYPES.length)
  })

  it('refuses an unknown blueprint', () => {
    expect(() => getBlueprint('essay' as BlueprintId)).toThrow(ValidationError)
  })
})

describe('BUILT_IN_TEMPLATES', () => {
  it('ships full, writing-only and blank layouts', () => {
    expect(BUILT_IN_TEMPLATES.map((t) => [t.id, moduleIds(t.layout)])).toEqual([
      ['builtin-full-novel', [...DEFAULT_MODULE_IDS]],
      ['builtin-minimal-writing', ['manuscript']],
      ['builtin-blank', ['manuscript', 'ideas']]
    ])
    for (const template of BUILT_IN_TEMPLATES) expect(template.builtIn).toBe(true)
  })
})

describe('converting a layout from the first design', () => {
  const entry = (moduleId: string, patch: object = {}) => ({
    moduleId,
    groupId: null,
    hidden: false,
    label: null,
    ...patch
  })
  const convert = (modules: unknown[], groups: unknown[] = []) =>
    normalizeLayout({ version: 1, groups, modules }, EMPTY)

  it('keeps the manuscript entry and carries the notes entry over to ideas', () => {
    const next = convert(
      [entry('manuscript', { label: 'Book' }), entry('notes', { label: 'Scraps', hidden: true })],
      []
    )
    expect(next.modules.find((e) => e.moduleId === 'manuscript')?.label).toBe('Book')
    expect(next.modules.find((e) => e.moduleId === 'ideas')).toMatchObject({
      label: 'Scraps',
      hidden: true
    })
  })

  it('drops retired sections and adds the new default ones after the survivors', () => {
    const next = convert([
      entry('search'),
      entry('manuscript'),
      entry('characters'),
      entry('dashboard')
    ])
    expect(moduleIds(next)).toEqual(['manuscript', 'bible', 'plot', 'ideas', 'notebook'])
  })

  it('keeps groups and the group of a surviving entry', () => {
    const next = convert(
      [entry('manuscript', { groupId: 'g1' }), entry('notes', { groupId: 'g1' })],
      [{ id: 'g1', label: 'Writing' }]
    )
    expect(next.groups).toEqual([{ id: 'g1', label: 'Writing' }])
    expect(next.modules.filter((e) => e.groupId === 'g1').map((e) => e.moduleId)).toEqual([
      'manuscript',
      'ideas'
    ])
  })

  it('leaves a current layout alone, even an empty one or one without ideas', () => {
    expect(moduleIds(convert([]))).toEqual([])
    expect(moduleIds(convert([entry('manuscript'), entry('goals')]))).toEqual([
      'manuscript',
      'goals'
    ])
  })

  it('does not duplicate when both notes and ideas are present', () => {
    const next = convert([entry('notes', { label: 'Old' }), entry('ideas', { label: 'New' })])
    expect(next.modules.filter((e) => e.moduleId === 'ideas')).toHaveLength(1)
  })
})
