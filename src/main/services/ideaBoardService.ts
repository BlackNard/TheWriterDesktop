import { BOARD_LIMITS, TURN_KINDS, type IdeaBoard, type IdeaCard, type TurnKind } from '@shared/ideaBoard'
import { COLOURS } from '@shared/manuscript'
import type { DocNode, SceneColour } from '@shared/types'
import { isRecord, rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ProjectsRepo } from '../repos/projectsRepo'
import type { BibleService } from './bibleService'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import type { ManuscriptService } from './manuscriptService'
import type { NotesService } from './notesService'

interface IdeaRow {
  id: string
  projectId: string | null
  text: string
}

interface CardRow {
  id: string
  text: string
  x: number | null
  y: number | null
  colour: SceneColour | null
  groupName: string | null
  becameId: string | null
  becameKind: TurnKind | null
}

const TITLE_LENGTH = 60

function titleOf(text: string): string {
  const line = text.trim().split('\n')[0].trim()
  return [...line].slice(0, TITLE_LENGTH).join('').trim()
}

function docOf(text: string): DocNode {
  return {
    type: 'doc',
    content: text.split(/\r?\n/).map((line) =>
      line
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' }
    )
  }
}

function coordinate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ValidationError('A position is a number')
  }
  return Math.min(BOARD_LIMITS.reach, Math.max(0, Math.round(value)))
}

export class IdeaBoardService {
  private readonly projects: ProjectsRepo

  constructor(
    private readonly db: Db,
    private readonly makes: {
      manuscript: ManuscriptService
      bible: BibleService
      notes: NotesService
    }
  ) {
    this.projects = new ProjectsRepo(db)
  }

  get(projectId: string): IdeaBoard {
    const project = this.projects.find(requireId(projectId))
    if (!project) throw new NotFoundError(`Unknown project: ${projectId}`)
    return this.board(project.id)
  }

  place(ideaId: string, patch: unknown): IdeaBoard {
    const idea = this.requireIdea(ideaId)
    const known = ['x', 'y', 'colour', 'group']
    if (!isRecord(patch) || Object.keys(patch).some((key) => !known.includes(key))) {
      throw new ValidationError('Unknown change to a card')
    }
    const { x, y, colour, group } = patch
    if (colour !== undefined && !COLOURS.includes(colour as SceneColour)) {
      throw new ValidationError('Unknown colour')
    }
    if (group !== undefined && (typeof group !== 'string' || group.length > BOARD_LIMITS.group)) {
      throw new ValidationError('A group name is a short text')
    }
    this.db.transaction(() => {
      this.card(idea.id)
      const set = (column: string, value: string | number) =>
        this.db.run(`UPDATE idea_cards SET ${column} = ? WHERE idea_id = ?`, value, idea.id)
      if (x !== undefined) set('x', coordinate(x))
      if (y !== undefined) set('y', coordinate(y))
      if (colour !== undefined) set('colour', colour as string)
      if (typeof group === 'string') set('group_name', rejectNull(group).trim())
    })
    return this.board(idea.projectId)
  }

  link(firstId: string, secondId: unknown, on: unknown): IdeaBoard {
    const first = this.requireIdea(firstId)
    const second = this.requireIdea(secondId)
    if (typeof on !== 'boolean') throw new ValidationError('Connected or not')
    if (first.id === second.id || first.projectId !== second.projectId) {
      throw new ValidationError('Connect two different ideas of one novel')
    }
    const pair = [first.id, second.id].sort()
    this.db.run(
      on
        ? 'INSERT INTO idea_links (first_id, second_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM idea_links WHERE first_id = ? AND second_id = ?',
      ...pair
    )
    return this.board(first.projectId)
  }

  turn(ideaId: string, kind: unknown, ownerId: unknown): IdeaBoard {
    const idea = this.requireIdea(ideaId)
    if (!TURN_KINDS.includes(kind as TurnKind)) throw new ValidationError('Unknown kind')
    this.db.transaction(() => {
      this.card(idea.id)
      const turned = this.db.get<{ id: string | null }>(
        'SELECT became_id AS id FROM idea_cards WHERE idea_id = ?',
        idea.id
      )
      if (turned?.id) throw new ValidationError('This idea was already used')
      const made = this.make(idea, kind as TurnKind, ownerId)
      this.db.run(
        'UPDATE idea_cards SET became_id = ?, became_kind = ? WHERE idea_id = ?',
        made,
        kind as string,
        idea.id
      )
    })
    return this.board(idea.projectId)
  }

  private make(idea: IdeaRow & { projectId: string }, kind: TurnKind, ownerId: unknown): string {
    const { manuscript, bible, notes } = this.makes
    const title = titleOf(idea.text)
    const note = (owner: string) =>
      notes.create(owner, { typeKey: 'note', title, folderId: null, body: docOf(idea.text) })
    if (kind === 'chapter' || kind === 'scene') {
      const { id } = manuscript.create(idea.projectId, { typeKey: kind, parentId: null, title })
      if (kind === 'chapter') manuscript.replaceBody(id, docOf(idea.text))
      else manuscript.update(id, { heading: title, synopsis: idea.text })
      return id
    }
    if (kind === 'note') {
      const owner = this.db.get(
        "SELECT 1 FROM items WHERE id = ? AND project_id = ? AND kind = 'entity'",
        typeof ownerId === 'string' ? ownerId : '',
        idea.projectId
      )
      if (!owner) throw new NotFoundError('Unknown profile for the note')
      note(ownerId as string)
      return ownerId as string
    }
    const { id } = bible.create(idea.projectId, { typeKey: kind, parentId: null, title })
    note(id)
    return id
  }

  private card(ideaId: string): void {
    this.db.run('INSERT INTO idea_cards (idea_id) VALUES (?) ON CONFLICT DO NOTHING', ideaId)
  }

  private requireIdea(raw: unknown): IdeaRow & { projectId: string } {
    if (typeof raw !== 'string') throw new ValidationError('Idea id must be text')
    const idea = this.db.get<IdeaRow>(
      'SELECT id, project_id AS projectId, text FROM ideas WHERE id = ?',
      requireId(raw)
    )
    if (!idea?.projectId) throw new NotFoundError(`Unknown idea of a novel: ${raw}`)
    return { ...idea, projectId: idea.projectId }
  }

  private board(projectId: string): IdeaBoard {
    const cards = this.db
      .all<CardRow>(
        `SELECT ideas.id, ideas.text, x, y, colour, group_name AS groupName,
                became_id AS becameId, became_kind AS becameKind
         FROM ideas LEFT JOIN idea_cards ON idea_id = ideas.id
         WHERE project_id = ? ORDER BY created_at, ideas.rowid`,
        projectId
      )
      .map(
        (row): IdeaCard => ({
          id: row.id,
          text: row.text,
          x: row.x,
          y: row.y,
          colour: row.colour ?? 'none',
          group: row.groupName ?? '',
          became:
            row.becameId && row.becameKind ? { id: row.becameId, kind: row.becameKind } : null
        })
      )
    const links = this.db
      .all<{ first: string; second: string }>(
        `SELECT first_id AS first, second_id AS second FROM idea_links
         JOIN ideas AS a ON a.id = first_id JOIN ideas AS b ON b.id = second_id
         WHERE a.project_id = ? AND b.project_id = ?`,
        projectId,
        projectId
      )
      .map(({ first, second }): [string, string] => [first, second])
    return { cards, links }
  }
}
