import { describe, expect, it } from 'vitest'
import { startupMessage, type StartupFailureReason } from './startupMessages'

const REASONS: Record<StartupFailureReason, [english: string, arabic: string]> = {
  'newer-schema': [
    'Your library was saved by a newer version of TheWriter. Install that version to open it.',
    'حُفظت مكتبتك بإصدار أحدث من TheWriter. ثبّت ذلك الإصدار لفتحها.'
  ],
  corrupt: [
    'Your library file is missing, damaged or cannot be opened.',
    'ملف مكتبتك مفقود أو تالف أو يتعذّر فتحه.'
  ],
  'backup-failed': [
    'A safety backup could not be made, so your library was not upgraded.',
    'تعذّر إنشاء نسخة احتياطية للأمان، لذلك لم تتم ترقية مكتبتك.'
  ],
  'migration-failed': ['Your library could not be upgraded.', 'تعذّرت ترقية مكتبتك.'],
  unexpected: [
    'Something unexpected went wrong while starting.',
    'حدث خطأ غير متوقع أثناء بدء التشغيل.'
  ],
  'user-data': ['The folder for your library could not be prepared.', 'تعذّر تجهيز مجلد مكتبتك.']
}

const STEPS: Record<StartupFailureReason, [english: string, arabic: string]> = {
  'newer-schema': [
    'Install the newest version of TheWriter over this one. Your library has not been changed.',
    'ثبّت أحدث إصدار من TheWriter فوق هذا الإصدار. لم تتغير مكتبتك.'
  ],
  'corrupt': [
    'Do not delete anything. Move library.db, library.db-wal and library.db-journal, if present, from the folder above the backups folder to a safe place. Copy the newest file from the backups folder there, rename it to library.db and start TheWriter again.',
    'لا تحذف شيئًا. انقل الملفات library.db وlibrary.db-wal وlibrary.db-journal، إن وُجدت، من المجلد الذي يحوي مجلد النسخ الاحتياطية إلى مكان آمن. انسخ أحدث ملف من مجلد النسخ الاحتياطية إلى هناك، وغيّر اسمه إلى library.db ثم شغّل TheWriter من جديد.'
  ],
  'backup-failed': [
    'Free some disk space, make sure the backups folder can be written to, then start TheWriter again.',
    'وفّر مساحة على القرص، وتأكد من إمكانية الكتابة في مجلد النسخ الاحتياطية، ثم شغّل TheWriter من جديد.'
  ],
  'migration-failed': [
    'Your library has not been changed. Start TheWriter again; if this repeats, keep using the previous version and report the details below.',
    'لم تتغير مكتبتك. شغّل TheWriter من جديد، وإن تكرر الأمر فابقَ على الإصدار السابق وأبلغ بالتفاصيل أدناه.'
  ],
  'unexpected': [
    'Restart your computer and try again. If this repeats, report the details below.',
    'أعد تشغيل الحاسوب وحاول من جديد. إن تكرر الأمر فأبلغ بالتفاصيل أدناه.'
  ],
  'user-data': [
    'Make sure your disk has free space and that you can write to your user folder, then start TheWriter again.',
    'تأكد من وجود مساحة على القرص ومن إمكانية الكتابة في مجلد المستخدم، ثم شغّل TheWriter من جديد.'
  ]
}

const CASES = Object.entries(REASONS) as [StartupFailureReason, [string, string]][]
const BACKUPS = 'C:\\Users\\سارة\\AppData\\Roaming\\TheWriter\\backups'

const rightToLeft = (line: string) => `\u202B${line}\u202C`
const leftToRight = (line: string) => `\u202A${line}\u202C`

describe('startupMessage', () => {
  it.each(CASES)('explains %s in English', (reason, [english]) => {
    expect(startupMessage('en-US', { reason, detail: 'EPERM: open' })).toEqual({
      title: 'TheWriter could not start',
      body: `${english}\n\n${STEPS[reason][0]}\n\nEPERM: open`
    })
  })

  it.each(CASES)('explains %s in Arabic', (reason, [, arabic]) => {
    expect(startupMessage('ar-EG', { reason, detail: 'EPERM: open' })).toEqual({
      title: rightToLeft('تعذّر تشغيل TheWriter'),
      body: `${rightToLeft(arabic)}\n\n${rightToLeft(STEPS[reason][1])}\n\n${leftToRight('EPERM: open')}`
    })
  })

  it.each(['', 'fr-FR'])('falls back to English for the locale "%s"', (locale) => {
    expect(startupMessage(locale, { reason: 'corrupt', detail: 'x' }).title).toBe(
      'TheWriter could not start'
    )
  })

  it('puts the backups folder on its own line in English', () => {
    const { body } = startupMessage('en', {
      reason: 'corrupt',
      detail: 'EPERM: open',
      backupsDir: BACKUPS
    })
    expect(body).toBe(
      `${REASONS.corrupt[0]}\n\n${STEPS.corrupt[0]}\n\nBackups folder:\n${BACKUPS}\n\nEPERM: open`
    )
  })

  it('keeps the backups folder left to right on its own line in Arabic', () => {
    const { body } = startupMessage('ar', {
      reason: 'corrupt',
      detail: 'EPERM: open',
      backupsDir: BACKUPS
    })
    expect(body.split('\n')).toEqual([
      rightToLeft(REASONS.corrupt[1]),
      '',
      rightToLeft(STEPS.corrupt[1]),
      '',
      rightToLeft('مجلد النسخ الاحتياطية:'),
      leftToRight(BACKUPS),
      '',
      leftToRight('EPERM: open')
    ])
  })

  it('keeps every line of a long detail left to right in Arabic', () => {
    const { body } = startupMessage('ar', {
      reason: 'unexpected',
      detail: 'Error: boom\n\n    at start'
    })
    expect(body.split('\n').slice(4)).toEqual([
      leftToRight('Error: boom'),
      '',
      leftToRight('    at start')
    ])
  })

  it.each([undefined, ''])('leaves out an unknown backups folder (%j)', (backupsDir) => {
    const { body } = startupMessage('en', { reason: 'unexpected', detail: 'x', backupsDir })
    expect(body).not.toContain('Backups folder')
  })
})
