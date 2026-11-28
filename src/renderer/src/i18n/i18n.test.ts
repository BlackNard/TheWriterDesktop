import { BLUEPRINTS } from '@shared/blueprints'
import { ENTITY_TYPES } from '@shared/entityTypes'
import { MODULES } from '@shared/modules'
import { BUILT_IN_TEMPLATES } from '@shared/templates'
import { afterEach, describe, expect, it } from 'vitest'
import ar from './ar.json'
import en from './en.json'
import { applyLanguage, detectLanguage, i18n } from './index'

function flatten(tree: object, prefix = ''): [string, unknown][] {
  return Object.entries(tree).flatMap(([key, value]): [string, unknown][] =>
    typeof value === 'object' && value !== null
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]]
  )
}

const english = new Map(flatten(en))
const arabic = new Map(flatten(ar))

const sharedKeys = [
  ...MODULES.map((module) => module.titleKey),
  ...BLUEPRINTS.flatMap((blueprint) => [blueprint.labelKey, blueprint.descriptionKey]),
  ...ENTITY_TYPES.map((type) => type.labelKey),
  ...BUILT_IN_TEMPLATES.map((template) => template.name)
]

afterEach(() => {
  applyLanguage('en')
})

describe('detectLanguage', () => {
  it('recognises Arabic locales and falls back to English', () => {
    expect(detectLanguage('ar')).toBe('ar')
    expect(detectLanguage('ar-EG')).toBe('ar')
    expect(detectLanguage('en-US')).toBe('en')
    expect(detectLanguage('')).toBe('en')
  })
})

describe('applyLanguage', () => {
  it('switches the document to Arabic and right to left', () => {
    applyLanguage('ar')
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(document.documentElement).toHaveAttribute('lang', 'ar')
    expect(i18n.t('module.notes.title')).toBe(arabic.get('module.notes.title'))
  })

  it('switches the document back to left to right', () => {
    applyLanguage('ar')
    applyLanguage('en')
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
    expect(document.documentElement).toHaveAttribute('lang', 'en')
    expect(i18n.t('module.notes.title')).toBe(english.get('module.notes.title'))
  })
})

describe('translation files', () => {
  it('have identical key sets', () => {
    expect([...arabic.keys()].sort()).toEqual([...english.keys()].sort())
  })

  it.each(sharedKeys)('contain %s in both languages', (key) => {
    expect(english.has(key)).toBe(true)
    expect(arabic.has(key)).toBe(true)
  })

  it('have no empty values', () => {
    for (const [key, value] of [...english, ...arabic]) {
      expect(String(value).trim(), key).not.toBe('')
    }
  })

  it('are written in Arabic in the Arabic file', () => {
    for (const [key, value] of arabic) {
      expect(String(value), key).toMatch(/\p{Script=Arabic}/u)
    }
  })
})
