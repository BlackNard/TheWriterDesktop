import { BrowserWindow, dialog } from 'electron'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SECURE_WEB_PREFERENCES } from '../security'
import type { PageSize } from '@shared/pageSetup'
import { woffToSfnt } from './fontEmbed'
import type { EmbeddedFont } from './docx'
import type { FileChoices } from './exportService'

interface Face {
  family: string
  prefix: string
  weight: number
  style: 'normal' | 'italic'
}

const FACES: Face[] = [
  { family: 'Book', prefix: 'ibm-plex-sans-latin-400-normal', weight: 400, style: 'normal' },
  { family: 'Book', prefix: 'ibm-plex-sans-latin-700-normal', weight: 700, style: 'normal' },
  { family: 'Book Arabic', prefix: 'noto-naskh-arabic-arabic-400-normal', weight: 400, style: 'normal' },
  { family: 'Book Arabic', prefix: 'noto-naskh-arabic-arabic-700-normal', weight: 700, style: 'normal' },
  { family: 'Page', prefix: 'literata-latin-400-normal', weight: 400, style: 'normal' },
  { family: 'Page', prefix: 'literata-latin-400-italic', weight: 400, style: 'italic' },
  { family: 'Page', prefix: 'literata-latin-700-normal', weight: 700, style: 'normal' },
  { family: 'Page', prefix: 'literata-latin-700-italic', weight: 700, style: 'italic' },
  { family: 'Page', prefix: 'noto-naskh-arabic-arabic-400-normal', weight: 400, style: 'normal' },
  { family: 'Page', prefix: 'noto-naskh-arabic-arabic-700-normal', weight: 700, style: 'normal' }
]

const ARABIC_RANGE =
  'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC'

export function printFonts(assets: string = join(__dirname, '../renderer/assets')): string {
  let names: string[]
  try {
    names = readdirSync(assets)
  } catch {
    return ''
  }
  return FACES.flatMap(({ family, prefix, weight, style }) => {
    const file = names.find((name) => name.startsWith(prefix) && name.endsWith('.woff2'))
    if (!file) return []
    const data = readFileSync(join(assets, file)).toString('base64')
    const range = family === 'Page' && prefix.includes('-arabic-') ? ` unicode-range: ${ARABIC_RANGE};` : ''
    return [
      `@font-face { font-family: '${family}'; font-weight: ${weight}; font-style: ${style}; src: url(data:font/woff2;base64,${data}) format('woff2');${range} }`
    ]
  }).join('\n')
}

const EMBEDDED: { family: EmbeddedFont['family']; style: EmbeddedFont['style']; prefix: string }[] = [
  { family: 'Literata', style: 'regular', prefix: 'literata-latin-400-normal' },
  { family: 'Literata', style: 'bold', prefix: 'literata-latin-700-normal' },
  { family: 'Literata', style: 'italic', prefix: 'literata-latin-400-italic' },
  { family: 'Literata', style: 'boldItalic', prefix: 'literata-latin-700-italic' },
  { family: 'Noto Naskh Arabic', style: 'regular', prefix: 'noto-naskh-arabic-arabic-400-normal' },
  { family: 'Noto Naskh Arabic', style: 'bold', prefix: 'noto-naskh-arabic-arabic-700-normal' }
]

export function embeddedFonts(assets: string = join(__dirname, '../renderer/assets')): EmbeddedFont[] {
  let names: string[]
  try {
    names = readdirSync(assets)
  } catch {
    return []
  }
  return EMBEDDED.flatMap(({ family, style, prefix }) => {
    const file = names.find((name) => name.startsWith(prefix) && name.endsWith('.woff'))
    if (!file) return []
    try {
      return [{ family, style, data: woffToSfnt(readFileSync(join(assets, file))) }]
    } catch {
      return []
    }
  })
}

async function printPdf(html: string, size: PageSize): Promise<Buffer> {
  const folder = mkdtempSync(join(tmpdir(), 'thewriter-print-'))
  const window = new BrowserWindow({
    show: false,
    webPreferences: { ...SECURE_WEB_PREFERENCES, javascript: false }
  })
  try {
    const page = join(folder, 'book.html')
    writeFileSync(page, html)
    await window.loadFile(page)
    return await window.webContents.printToPDF({
      pageSize: size === 'letter' ? 'Letter' : 'A4',
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  } finally {
    window.destroy()
    rmSync(folder, { recursive: true, force: true })
  }
}

export function fileChoices(parent: () => BrowserWindow | undefined): FileChoices {
  const owner = () => parent() as BrowserWindow
  const filters = (extension: string) => [{ name: extension.toUpperCase(), extensions: [extension] }]
  return {
    async saveAs(defaultName, extension) {
      const chosen = await dialog.showSaveDialog(owner(), {
        defaultPath: defaultName,
        filters: filters(extension)
      })
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath
    },
    async folder() {
      const chosen = await dialog.showOpenDialog(owner(), {
        properties: ['openDirectory', 'createDirectory']
      })
      return chosen.canceled ? null : (chosen.filePaths[0] ?? null)
    },
    async open(extension) {
      const chosen = await dialog.showOpenDialog(owner(), {
        properties: ['openFile'],
        filters: filters(extension)
      })
      return chosen.canceled ? null : (chosen.filePaths[0] ?? null)
    },
    printPdf
  }
}
