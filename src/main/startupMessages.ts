import { detectLanguage } from '@shared/language'
import type { Language } from '@shared/types'
import type { StartupFailureKind } from './bootstrap'

export type StartupFailureReason = StartupFailureKind | 'user-data'

export interface StartupFailure {
  reason: StartupFailureReason
  detail: string
  backupsDir?: string
}

interface Texts {
  title: string
  backupsFolder: string
  explanations: Record<StartupFailureReason, string>
}

const TEXTS: Record<Language, Texts> = {
  en: {
    title: 'TheWriter could not start',
    backupsFolder: 'Backups folder:',
    explanations: {
      'newer-schema':
        'Your library was saved by a newer version of TheWriter. Install that version to open it.',
      corrupt: 'Your library file is missing, damaged or cannot be opened.',
      'backup-failed': 'A safety backup could not be made, so your library was not upgraded.',
      'migration-failed': 'Your library could not be upgraded.',
      unexpected: 'Something unexpected went wrong while starting.',
      'user-data': 'The folder for your library could not be prepared.'
    }
  },
  ar: {
    title: 'تعذّر تشغيل TheWriter',
    backupsFolder: 'مجلد النسخ الاحتياطية:',
    explanations: {
      'newer-schema': 'حُفظت مكتبتك بإصدار أحدث من TheWriter. ثبّت ذلك الإصدار لفتحها.',
      corrupt: 'ملف مكتبتك مفقود أو تالف أو يتعذّر فتحه.',
      'backup-failed': 'تعذّر إنشاء نسخة احتياطية للأمان، لذلك لم تتم ترقية مكتبتك.',
      'migration-failed': 'تعذّرت ترقية مكتبتك.',
      unexpected: 'حدث خطأ غير متوقع أثناء بدء التشغيل.',
      'user-data': 'تعذّر تجهيز مجلد مكتبتك.'
    }
  }
}

const LEFT_TO_RIGHT = '\u202a'
const RIGHT_TO_LEFT = '\u202b'
const END_DIRECTION = '\u202c'

export function startupMessage(
  locale: string,
  failure: StartupFailure
): { title: string; body: string } {
  const language = detectLanguage(locale)
  const texts = TEXTS[language]
  const embed = (text: string, direction: string) =>
    language === 'ar' && text ? `${direction}${text}${END_DIRECTION}` : text
  const translated = (text: string) => embed(text, RIGHT_TO_LEFT)
  const technical = (text: string) =>
    text
      .split('\n')
      .map((line) => embed(line, LEFT_TO_RIGHT))
      .join('\n')

  const sections = [translated(texts.explanations[failure.reason])]
  if (failure.backupsDir) {
    sections.push(`${translated(texts.backupsFolder)}\n${technical(failure.backupsDir)}`)
  }
  sections.push(technical(failure.detail))
  return { title: translated(texts.title), body: sections.join('\n\n') }
}
