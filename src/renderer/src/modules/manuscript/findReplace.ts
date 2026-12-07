import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface Search {
  term: string
  caseSensitive: boolean
}

export interface Match {
  from: number
  to: number
}

export interface MatchState extends Search {
  matches: Match[]
  current: number
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    findReplace: {
      setSearch(search: Search & { after?: number }): ReturnType
      findNext(): ReturnType
      findPrevious(): ReturnType
      replaceCurrent(replacement: string): ReturnType
      replaceEvery(replacement: string): ReturnType
    }
  }
}

interface Change extends Partial<Search> {
  current?: number
  after?: number
}

const key = new PluginKey<MatchState>('findReplace')
const EMPTY: MatchState = { term: '', caseSensitive: false, matches: [], current: 0 }
const BREAK = '\u0000'
const ARABIC_MARK = /[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed]/

function withoutMarks(text: string): { bare: string; positions: number[] } {
  let bare = ''
  const positions: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    if (ARABIC_MARK.test(text[index])) continue
    bare += text[index]
    positions.push(index)
  }
  return { bare, positions }
}

function endOf(text: string, last: number): number {
  let end = last + 1
  while (end < text.length && ARABIC_MARK.test(text[end])) end += 1
  return end
}

export function matchState(state: EditorState): MatchState {
  return key.getState(state) ?? EMPTY
}

function plainSpaces(text: string): string {
  return text.replace(/\u00a0/g, ' ')
}

function lower(text: string): string {
  let folded = ''
  for (const character of text) {
    const small = character.toLowerCase()
    folded += small.length === character.length ? small : character
  }
  return folded
}

function findMatches(doc: DocumentNode, { term, caseSensitive }: Search): Match[] {
  if (!term) return []
  const fold = (value: string) => plainSpaces(caseSensitive ? value : lower(value))
  const exact = ARABIC_MARK.test(term)
  const needle = fold(term)
  const matches: Match[] = []
  doc.descendants((node, position) => {
    if (!node.isTextblock) return true
    const text = node.textBetween(0, node.content.size, '', BREAK)
    const folded = fold(text)
    const { bare, positions } = exact
      ? { bare: folded, positions: Array.from({ length: folded.length }, (_, index) => index) }
      : withoutMarks(folded)
    let index = bare.indexOf(needle)
    while (index !== -1) {
      const start = positions[index]
      const last = positions[index + needle.length - 1]
      const end = exact ? last + 1 : endOf(folded, last)
      matches.push({ from: position + 1 + start, to: position + 1 + end })
      index = bare.indexOf(needle, index + 1)
    }
    return false
  })
  return matches
}

function nextState(transaction: Transaction, previous: MatchState): MatchState {
  const change = transaction.getMeta(key) as Change | undefined
  const searched = change?.term !== undefined
  const term = change?.term ?? previous.term
  const caseSensitive = change?.caseSensitive ?? previous.caseSensitive
  if (!searched && !transaction.docChanged) {
    return change?.current === undefined ? previous : { ...previous, current: change.current }
  }
  const matches = findMatches(transaction.doc, { term, caseSensitive })
  let current = searched ? 0 : Math.min(previous.current, Math.max(0, matches.length - 1))
  if (change?.after !== undefined) {
    const after = change.after
    current = Math.max(
      0,
      matches.findIndex((match) => match.from >= after)
    )
  }
  return { term, caseSensitive, matches, current }
}

function separate(matches: Match[]): Match[] {
  let end = 0
  return matches.filter((match) => {
    if (match.from < end) return false
    end = match.to
    return true
  })
}

function replace(transaction: Transaction, match: Match, replacement: string): void {
  if (replacement) transaction.insertText(replacement, match.from, match.to)
  else transaction.delete(match.from, match.to)
}

export const FindReplace = Extension.create({
  name: 'findReplace',

  addProseMirrorPlugins() {
    return [
      new Plugin<MatchState>({
        key,
        state: { init: () => EMPTY, apply: nextState },
        props: {
          decorations(state) {
            const { matches, current } = matchState(state)
            return DecorationSet.create(
              state.doc,
              matches.map((match, index) =>
                Decoration.inline(match.from, match.to, {
                  class: index === current ? 'find-match find-match-current' : 'find-match'
                })
              )
            )
          }
        }
      })
    ]
  },

  addCommands() {
    const step =
      (by: 1 | -1) =>
      () =>
      ({ state, tr, dispatch }: { state: EditorState; tr: Transaction; dispatch?: unknown }) => {
        const { matches, current } = matchState(state)
        if (matches.length === 0) return false
        if (dispatch) tr.setMeta(key, { current: (current + by + matches.length) % matches.length })
        return true
      }
    return {
      setSearch:
        (search) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(key, search)
          return true
        },
      findNext: step(1),
      findPrevious: step(-1),
      replaceCurrent:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const { matches, current } = matchState(state)
          const match = matches[current]
          if (!match) return false
          if (dispatch) {
            replace(closeHistory(tr), match, replacement)
            tr.setMeta(key, { after: match.from + replacement.length })
          }
          return true
        },
      replaceEvery:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const matches = separate(matchState(state).matches)
          if (matches.length === 0) return false
          if (dispatch) {
            closeHistory(tr)
            for (const match of matches.reverse()) replace(tr, match, replacement)
          }
          return true
        }
    }
  }
})
