import { BrowserWindow, dialog } from 'electron'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SECURE_WEB_PREFERENCES } from '../security'
import type { FileChoices } from './exportService'

const FACES = [
  { family: 'Book', prefix: 'ibm-plex-sans-latin-400-normal', weight: 400 },
  { family: 'Book', prefix: 'ibm-plex-sans-latin-700-normal', weight: 700 },
  { family: 'Book Arabic', prefix: 'noto-naskh-arabic-arabic-400-normal', weight: 400 },
  { family: 'Book Arabic', prefix: 'noto-naskh-arabic-arabic-700-normal', weight: 700 }
]

export function printFonts(assets: string = join(__dirname, '../renderer/assets')): string {
  let names: string[]
  try {
    names = readdirSync(assets)
  } catch {
    return ''
  }
  return FACES.flatMap(({ family, prefix, weight }) => {
    const file = names.find((name) => name.startsWith(prefix) && name.endsWith('.woff2'))
    if (!file) return []
    const data = readFileSync(join(assets, file)).toString('base64')
    return [
      `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url(data:font/woff2;base64,${data}) format('woff2'); }`
    ]
  }).join('\n')
}

async function printPdf(html: string): Promise<Buffer> {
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
      pageSize: 'A5',
      printBackground: true,
      margins: { top: 0.7, bottom: 0.7, left: 0.6, right: 0.6 }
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
