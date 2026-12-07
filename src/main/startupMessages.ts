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
  steps: Record<StartupFailureReason, string>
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
    },
    steps: {
      'newer-schema': 'Install the newest version of TheWriter over this one. Your library has not been changed.',
      corrupt: 'Do not delete anything. Move library.db, library.db-wal and library.db-journal, if present, from the folder above the backups folder to a safe place. Copy the newest file from the backups folder there, rename it to library.db and start TheWriter again.',
      'backup-failed': 'Free some disk space, make sure the backups folder can be written to, then start TheWriter again.',
      'migration-failed': 'Your library has not been changed. Start TheWriter again; if this repeats, keep using the previous version and report the details below.',
      unexpected: 'Restart your computer and try again. If this repeats, report the details below.',
      'user-data': 'Make sure your disk has free space and that you can write to your user folder, then start TheWriter again.'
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
    },
    steps: {
      'newer-schema': 'ثبّت أحدث إصدار من TheWriter فوق هذا الإصدار. لم تتغير مكتبتك.',
      corrupt: 'لا تحذف شيئًا. انقل الملفات library.db وlibrary.db-wal وlibrary.db-journal، إن وُجدت، من المجلد الذي يحوي مجلد النسخ الاحتياطية إلى مكان آمن. انسخ أحدث ملف من مجلد النسخ الاحتياطية إلى هناك، وغيّر اسمه إلى library.db ثم شغّل TheWriter من جديد.',
      'backup-failed': 'وفّر مساحة على القرص، وتأكد من إمكانية الكتابة في مجلد النسخ الاحتياطية، ثم شغّل TheWriter من جديد.',
      'migration-failed': 'لم تتغير مكتبتك. شغّل TheWriter من جديد، وإن تكرر الأمر فابقَ على الإصدار السابق وأبلغ بالتفاصيل أدناه.',
      unexpected: 'أعد تشغيل الحاسوب وحاول من جديد. إن تكرر الأمر فأبلغ بالتفاصيل أدناه.',
      'user-data': 'تأكد من وجود مساحة على القرص ومن إمكانية الكتابة في مجلد المستخدم، ثم شغّل TheWriter من جديد.'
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

  const sections = [
    translated(texts.explanations[failure.reason]),
    translated(texts.steps[failure.reason])
  ]
  if (failure.backupsDir) {
    sections.push(`${translated(texts.backupsFolder)}\n${technical(failure.backupsDir)}`)
  }
  sections.push(technical(failure.detail))
  return { title: translated(texts.title), body: sections.join('\n\n') }
}
