import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bookPageCount,
  bookToHtml,
  chapterToMarkdown,
  fileNameFrom,
  type Book
} from '@shared/exportDoc'
import { validBreaks, type BreakAddress } from '@shared/pageAddress'
import { DEFAULT_PAGE_SIZE, pageMetrics, type PageSize } from '@shared/pageSetup'
import { chaptersOf } from '@shared/outline'
import type { DocNode, ExportFormat } from '@shared/types'
import { isRecord, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ProjectsRepo } from '../repos/projectsRepo'
import type { LibraryService } from '../services/libraryService'
import type { ManuscriptService } from '../services/manuscriptService'
import { NotFoundError } from '../services/errors'
import { requireId } from '../services/ids'
import { bookToDocx, type EmbeddedFont } from './docx'
import { exportNovel, importNovel } from './novelFile'

export const NOVEL_EXTENSION = 'twnovel'
const LARGEST_IMPORT = 300 * 1024 * 1024
const FORMATS: readonly ExportFormat[] = ['pdf', 'docx', 'markdown']

export interface FileChoices {
  saveAs(defaultName: string, extension: string): Promise<string | null>
  folder(): Promise<string | null>
  open(extension: string): Promise<string | null>
  printPdf(html: string, size: PageSize): Promise<Buffer>
}

function writeWhole(file: string, data: Buffer | string): void {
  const temporary = `${file}.part`
  try {
    writeFileSync(temporary, data)
    renameSync(temporary, file)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

function freshFolder(parent: string, name: string): string {
  for (let attempt = 1; ; attempt += 1) {
    const folder = join(parent, attempt === 1 ? name : `${name} (${attempt})`)
    if (!existsSync(folder)) {
      mkdirSync(folder)
      return folder
    }
  }
}

export interface PageAssets {
  css: string
  fonts: () => EmbeddedFont[]
}

export class ExportService {
  private readonly projects: ProjectsRepo

  constructor(
    private readonly db: Db,
    private readonly sources: { manuscript: ManuscriptService; library: LibraryService },
    private readonly files: FileChoices,
    private readonly fonts: () => string = () => '',
    private readonly pageAssets: PageAssets = { css: '', fonts: () => [] }
  ) {
    this.projects = new ProjectsRepo(db)
  }

  async book(projectId: string, request: unknown): Promise<{ saved: boolean; pages: number }> {
    if (!isRecord(request) || !FORMATS.includes(request.format as ExportFormat)) {
      throw new ValidationError('Unknown kind of export')
    }
    const { chapterId } = request
    if (chapterId !== null && typeof chapterId !== 'string') {
      throw new ValidationError('Unknown chapter')
    }
    const format = request.format as ExportFormat
    const { book, size } = this.read(projectId, chapterId)
    const name = fileNameFrom(chapterId ? book.chapters[0].title : book.title)

    if (format === 'markdown') {
      const parent = await this.files.folder()
      if (!parent) return { saved: false, pages: 0 }
      const folder = freshFolder(parent, name)
      const width = String(book.chapters.length).length
      book.chapters.forEach((chapter, index) => {
        const number = String(index + 1).padStart(Math.max(2, width), '0')
        writeFileSync(
          join(folder, `${number} - ${fileNameFrom(chapter.title)}.md`),
          chapterToMarkdown(chapter)
        )
      })
      return { saved: true, pages: 0 }
    }

    const pages = this.pagesOf(book, request.pages)
    const file = await this.files.saveAs(`${name}.${format}`, format)
    if (!file) return { saved: false, pages: 0 }
    const metrics = pageMetrics(size)
    writeWhole(
      file,
      format === 'pdf'
        ? await this.files.printPdf(
            bookToHtml(book, this.fonts(), this.pageAssets.css, metrics, pages),
            size
          )
        : bookToDocx(book, metrics, pages, this.pageAssets.fonts())
    )
    return { saved: true, pages: bookPageCount({ ...book, cover: format === 'pdf' ? book.cover : null }, pages) }
  }

  async save(projectId: string): Promise<{ saved: boolean }> {
    const project = this.require(projectId)
    const file = await this.files.saveAs(
      `${fileNameFrom(project.title)}.${NOVEL_EXTENSION}`,
      NOVEL_EXTENSION
    )
    if (!file) return { saved: false }
    const novel = exportNovel(this.db, project.id)
    if (Buffer.byteLength(novel) > LARGEST_IMPORT) {
      throw new ValidationError('The novel is too large for one file')
    }
    writeWhole(file, novel)
    return { saved: true }
  }

  async load(): Promise<{ projectId: string | null }> {
    const file = await this.files.open(NOVEL_EXTENSION)
    if (!file) return { projectId: null }
    if (statSync(file).size > LARGEST_IMPORT) throw new ValidationError('The file is too large')
    return { projectId: importNovel(this.db, readFileSync(file, 'utf8')) }
  }

  private pagesOf(book: Book, raw: unknown): Record<string, BreakAddress[]> {
    if (!isRecord(raw)) throw new ValidationError('The page breaks are missing')
    const pages: Record<string, BreakAddress[]> = {}
    for (const chapter of book.chapters) {
      if (!Object.hasOwn(raw, chapter.id)) throw new ValidationError('The page breaks are missing')
      pages[chapter.id] = validBreaks(chapter.body, raw[chapter.id])
    }
    return pages
  }

  private read(projectId: string, chapterId: string | null): { book: Book; size: PageSize } {
    const project = this.require(projectId)
    const { manuscript, library } = this.sources
    const all = chaptersOf(manuscript.list(project.id))
    const wanted = chapterId === null ? all : all.filter((chapter) => chapter.id === chapterId)
    if (wanted.length === 0) throw new ValidationError('There is nothing to export yet')
    const novel = library.overview().novels.find((candidate) => candidate.id === project.id)
    return {
      size: novel?.pageSize ?? DEFAULT_PAGE_SIZE,
      book: {
        title: project.title,
        author: library.writer().name,
        language: project.language,
        cover: chapterId === null ? (novel?.cover ?? null) : null,
        titlePage: chapterId === null,
        chapters: wanted.map((chapter) => ({
          id: chapter.id,
          title: chapter.title,
          direction: chapter.direction,
          body: manuscript.get(chapter.id).body as DocNode | null
        }))
      }
    }
  }

  private require(id: string) {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project
  }
}
