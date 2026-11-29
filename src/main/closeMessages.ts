import type { Language } from '@shared/types'
import type { CloseProblem } from './closeGuard'

interface Texts {
  keepOpen: string
  closeAnyway: string
  problems: Record<CloseProblem, { message: string; detail: string }>
}

const TEXTS: Record<Language, Texts> = {
  en: {
    keepOpen: 'Keep open',
    closeAnyway: 'Close anyway',
    problems: {
      save: {
        message: 'Your latest changes were not saved.',
        detail: 'Keep TheWriter open, check your latest change and make it again. Closing now loses it.'
      },
      backup: {
        message: 'A backup is still being made.',
        detail: 'Keep TheWriter open until it finishes. Closing now may leave it incomplete.'
      }
    }
  },
  ar: {
    keepOpen: 'إبقاء التطبيق مفتوحًا',
    closeAnyway: 'الإغلاق على أي حال',
    problems: {
      save: {
        message: 'لم تُحفظ أحدث تغييراتك.',
        detail: 'أبقِ TheWriter مفتوحًا وتحقق من آخر تغيير ثم أجرِه مرة أخرى. الإغلاق الآن يؤدي إلى فقدانه.'
      },
      backup: {
        message: 'لا يزال إنشاء نسخة احتياطية جاريًا.',
        detail: 'أبقِ TheWriter مفتوحًا حتى تكتمل. قد يؤدي الإغلاق الآن إلى تركها ناقصة.'
      }
    }
  }
}

export function closeQuestion(language: Language, problem: CloseProblem) {
  const texts = TEXTS[language]
  return {
    type: 'warning' as const,
    title: 'TheWriter',
    ...texts.problems[problem],
    buttons: [texts.keepOpen, texts.closeAnyway],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }
}
