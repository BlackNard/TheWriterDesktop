import { describe, expect, it } from 'vitest'
import { BLUEPRINTS, getBlueprint } from './blueprints'
import { ENTITY_TYPES } from './entityTypes'
import { getModule, MODULES } from './modules'
import { BUILT_IN_TEMPLATES } from './templates'
import type { BlueprintId, ModuleId, WorkspaceLayout } from './types'
import { ValidationError } from './validation'
import { normalizeLayout, removeModule } from './workspace'

const UNIVERSAL: ModuleId[] = [
  'manuscript',
  'notes',
  'search',
  'assets',
  'version-history',
  'export',
  'tasks',
  'statistics',
  'dashboard'
]

const FICTION: ModuleId[] = [
  'characters',
  'locations',
  'timeline',
  'relationships',
  'scenes',
  'glossary'
]

const EMPTY: WorkspaceLayout = { version: 1, groups: [], modules: [] }

const moduleIds = (layout: WorkspaceLayout) => layout.modules.map((entry) => entry.moduleId)

describe('MODULES', () => {
  it('lists the universal modules followed by the fiction modules', () => {
    expect(MODULES.map((m) => m.id)).toEqual([...UNIVERSAL, ...FICTION])
    expect(MODULES.filter((m) => m.scope === 'universal').map((m) => m.id)).toEqual(UNIVERSAL)
    expect(MODULES.filter((m) => m.scope === 'fiction').map((m) => m.id)).toEqual(FICTION)
  })

  it('has unique ids', () => {
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length)
  })

  it('declares the entity types each module needs', () => {
    const required = Object.fromEntries(MODULES.map((m) => [m.id, m.requiredEntityTypeKeys]))
    expect(required).toEqual({
      manuscript: [],
      notes: [],
      search: [],
      assets: [],
      'version-history': [],
      export: [],
      tasks: [],
      statistics: [],
      dashboard: [],
      characters: ['character'],
      locations: ['world', 'location'],
      timeline: ['event'],
      relationships: ['character'],
      scenes: [],
      glossary: ['term']
    })
  })

  it('only requires entity types that exist', () => {
    const known = ENTITY_TYPES.map((type) => type.key)
    for (const module of MODULES) {
      for (const key of module.requiredEntityTypeKeys) expect(known).toContain(key)
    }
  })

  it('uses the module translation keys and names an icon', () => {
    for (const module of MODULES) {
      expect(module.titleKey).toBe(`module.${module.id}.title`)
      expect(module.icon).not.toBe('')
    }
  })

  it('finds a module by id', () => {
    expect(getModule('glossary').id).toBe('glossary')
  })

  it('throws a validation error for an unknown id', () => {
    expect(() => getModule('music' as ModuleId)).toThrow(ValidationError)
  })
})

describe('ENTITY_TYPES', () => {
  it('defines the five types with empty field lists and translation keys', () => {
    expect(ENTITY_TYPES.map((t) => t.key)).toEqual([
      'character',
      'world',
      'location',
      'event',
      'term'
    ])
    for (const type of ENTITY_TYPES) {
      expect(type.labelKey).toBe(`entityType.${type.key}.label`)
      expect(type.icon).not.toBe('')
      expect(type.fields).toEqual([])
    }
  })

  it('makes location a child of world and leaves the others at the top', () => {
    expect(Object.fromEntries(ENTITY_TYPES.map((t) => [t.key, t.parentKey]))).toEqual({
      character: null,
      world: null,
      location: 'world',
      event: null,
      term: null
    })
  })
})

describe('BLUEPRINTS', () => {
  it('offers exactly novel and blank', () => {
    expect(BLUEPRINTS.map((b) => b.id)).toEqual(['novel', 'blank'])
  })

  it('uses the blueprint translation keys and names an icon', () => {
    for (const blueprint of BLUEPRINTS) {
      expect(blueprint.labelKey).toBe(`blueprint.${blueprint.id}.label`)
      expect(blueprint.descriptionKey).toBe(`blueprint.${blueprint.id}.description`)
      expect(blueprint.icon).not.toBe('')
    }
  })

  it('gives novel all 15 modules, universal first, visible and ungrouped', () => {
    const { layout } = getBlueprint('novel')
    expect(moduleIds(layout)).toEqual([...UNIVERSAL, ...FICTION])
    expect(layout.modules).toHaveLength(15)
    expect(layout.groups).toEqual([])
    for (const entry of layout.modules) {
      expect(entry).toMatchObject({ groupId: null, hidden: false, label: null })
    }
  })

  it('gives novel all five entity types, covering what its modules need', () => {
    const novel = getBlueprint('novel')
    expect(novel.entityTypeKeys).toEqual(['character', 'world', 'location', 'event', 'term'])
    for (const id of moduleIds(novel.layout)) {
      for (const key of getModule(id).requiredEntityTypeKeys) {
        expect(novel.entityTypeKeys).toContain(key)
      }
    }
  })

  it('gives blank four modules and no entity types', () => {
    const blank = getBlueprint('blank')
    expect(moduleIds(blank.layout)).toEqual(['manuscript', 'notes', 'search', 'dashboard'])
    expect(blank.entityTypeKeys).toEqual([])
  })

  it('has layouts that survive normalization unchanged', () => {
    for (const blueprint of BLUEPRINTS) {
      expect(normalizeLayout(blueprint.layout, EMPTY)).toEqual(blueprint.layout)
    }
  })

  it('throws a validation error for an unknown id', () => {
    expect(() => getBlueprint('biography' as BlueprintId)).toThrow(ValidationError)
  })
})

describe('BUILT_IN_TEMPLATES', () => {
  const template = (id: string) => BUILT_IN_TEMPLATES.find((t) => t.id === id)!

  it('lists the three built-in templates named by translation key', () => {
    expect(BUILT_IN_TEMPLATES.map((t) => [t.id, t.name, t.builtIn])).toEqual([
      ['builtin-full-novel', 'template.builtin-full-novel.name', true],
      ['builtin-minimal-writing', 'template.builtin-minimal-writing.name', true],
      ['builtin-blank', 'template.builtin-blank.name', true]
    ])
  })

  it('lays out the full novel, minimal writing and blank workspaces', () => {
    expect(template('builtin-full-novel').layout).toEqual(getBlueprint('novel').layout)
    expect(moduleIds(template('builtin-minimal-writing').layout)).toEqual(['manuscript', 'notes'])
    expect(template('builtin-blank').layout).toEqual(getBlueprint('blank').layout)
  })

  it('has layouts that survive normalization unchanged', () => {
    for (const { layout } of BUILT_IN_TEMPLATES) {
      expect(normalizeLayout(layout, EMPTY)).toEqual(layout)
    }
  })
})

describe('shared constant data', () => {
  it('is unaffected when a caller changes a blueprint it was given', () => {
    const first = getBlueprint('blank')
    first.layout.modules[0].hidden = true
    first.layout.modules.pop()
    first.layout.groups.push({ id: 'g', label: 'G' })
    first.entityTypeKeys.push('character')

    const second = getBlueprint('blank')
    expect(second.layout.modules).toHaveLength(4)
    expect(second.layout.modules[0].hidden).toBe(false)
    expect(second.layout.groups).toEqual([])
    expect(second.entityTypeKeys).toEqual([])
    expect(BLUEPRINTS[1].layout.modules).toHaveLength(4)
  })

  it('is unaffected when a caller changes a layout derived from a constant', () => {
    const constant = BUILT_IN_TEMPLATES[0].layout
    const derived = removeModule(constant, 'glossary')
    derived.modules[0].label = 'Changed'

    const fallback = normalizeLayout(null, constant)
    fallback.modules[0].hidden = true

    expect(constant.modules[0]).toMatchObject({ label: null, hidden: false })
    expect(constant.modules).toHaveLength(15)
  })

  it('refuses direct changes', () => {
    expect(() => BLUEPRINTS[0].layout.modules.pop()).toThrow(TypeError)
    expect(() => {
      BUILT_IN_TEMPLATES[0].layout.modules[0].hidden = true
    }).toThrow(TypeError)
    expect(() => MODULES[9].requiredEntityTypeKeys.push('term')).toThrow(TypeError)
    expect(() => ENTITY_TYPES.pop()).toThrow(TypeError)
  })
})
