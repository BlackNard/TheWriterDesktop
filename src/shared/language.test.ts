import { describe, expect, it } from 'vitest'
import { detectLanguage } from './language'

describe('detectLanguage', () => {
  it.each(['ar', 'AR', 'Ar', 'ar-SA', 'ar-EG', 'AR-sa', 'ar-Arab-EG'])(
    'reads %j as Arabic',
    (locale) => {
      expect(detectLanguage(locale)).toBe('ar')
    }
  )

  it.each(['', 'en', 'en-US', 'fr-FR', 'arn', 'arc-IR', 'ar_SA', 'en-AR', ' ar'])(
    'reads %j as English',
    (locale) => {
      expect(detectLanguage(locale)).toBe('en')
    }
  )
})
