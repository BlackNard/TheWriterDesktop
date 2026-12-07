import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { editorExtensions } from './editorExtensions'
import { matchState } from './findReplace'

let editor: Editor

afterEach(() => editor.destroy())

function open(content: string): Editor {
  editor = new Editor({
    extensions: editorExtensions(() => ''),
    content,
    injectCSS: false
  })
  return editor
}

const search = (term: string, caseSensitive = false) =>
  editor.commands.setSearch({ term, caseSensitive })
const found = () =>
  matchState(editor.state).matches.map(({ from, to }) => editor.state.doc.textBetween(from, to))
const current = () => matchState(editor.state).current
const marked = () =>
  [...editor.view.dom.querySelectorAll('.find-match')].map((element) => [
    element.textContent,
    element.classList.contains('find-match-current')
  ])

describe('finding', () => {
  it('highlights every match and marks the current one', () => {
    open('<p>Rain, rain and RAIN</p>')
    search('rain')
    expect(found()).toEqual(['Rain', 'rain', 'RAIN'])
    expect(marked()).toEqual([
      ['Rain', true],
      ['rain', false],
      ['RAIN', false]
    ])
  })

  it('ignores Arabic vowel marks and elongation unless the term carries marks', () => {
    const marked = 'كَتَبَ'
    const long = 'كــتب'
    const plain = 'كتب'
    editor = open(`<p>${marked} ${long} ${plain}</p>`)
    editor.commands.setSearch({ term: plain, caseSensitive: false })
    const found = () =>
      matchState(editor.state).matches.map(({ from, to }) => editor.state.doc.textBetween(from, to))
    expect(found()).toEqual([marked, long, plain])
    editor.commands.setSearch({ term: marked, caseSensitive: true })
    expect(found()).toEqual([marked])
  })

  it('can match case', () => {
    open('<p>Rain, rain</p>')
    search('rain', true)
    expect(found()).toEqual(['rain'])
  })

  it('finds overlapping matches, words across formatting and Arabic, but not across paragraphs', () => {
    open('<p>aaa</p><p>st<strong>or</strong>m</p><p>البحر هادئ</p><p>end</p><p>less</p>')
    search('aa')
    expect(found()).toEqual(['aa', 'aa'])
    search('storm')
    expect(found()).toEqual(['storm'])
    search('البحر')
    expect(found()).toEqual(['البحر'])
    search('endless')
    expect(found()).toEqual([])
  })

  it('does not run a match across a line break', () => {
    open('<p>end<br>less</p><p>less</p>')
    search('endless')
    expect(found()).toEqual([])
    search('less')
    expect(found()).toEqual(['less', 'less'])
  })

  it('treats a non-breaking space like a space', () => {
    open('<p>deep&nbsp;water</p>')
    search('deep water')
    expect(found()).toHaveLength(1)
    search('deep water', true)
    expect(found()).toHaveLength(1)
  })

  it('keeps positions right after characters that change length in lower case', () => {
    open('<p>İİ storm 😀 storm</p>')
    search('STORM')
    expect(found()).toEqual(['storm', 'storm'])
  })

  it('steps forwards and backwards, wrapping at the ends', () => {
    open('<p>a b a b a</p>')
    search('a')
    editor.commands.findPrevious()
    expect(current()).toBe(2)
    editor.commands.findNext()
    expect(current()).toBe(0)
    editor.commands.findNext()
    expect(current()).toBe(1)
  })

  it('follows edits and clears with an empty term', () => {
    open('<p>sea</p>')
    search('sea')
    editor.commands.insertContentAt(4, ' sea')
    expect(found()).toEqual(['sea', 'sea'])
    search('')
    expect(found()).toEqual([])
    expect(marked()).toEqual([])
    expect(editor.commands.findNext()).toBe(false)
  })
})

describe('replacing', () => {
  it('replaces the current match, keeps its formatting and moves on', () => {
    open('<p><strong>cat</strong> and cat</p>')
    search('cat')
    editor.commands.replaceCurrent('dog')
    expect(editor.getHTML()).toBe('<p><strong>dog</strong> and cat</p>')
    expect(found()).toEqual(['cat'])
  })

  it('moves past a replacement that contains the term', () => {
    open('<p>cat cat</p>')
    search('cat')
    editor.commands.replaceCurrent('catfish')
    editor.commands.replaceCurrent('catfish')
    expect(editor.getText()).toBe('catfish catfish')
  })

  it('replaces all, including with nothing', () => {
    open('<p>one two one</p><p>one</p>')
    search('one')
    editor.commands.replaceEvery('three')
    expect(editor.getText({ blockSeparator: '\n' })).toBe('three two three\nthree')
    search('three')
    editor.commands.replaceEvery('')
    expect(editor.getText({ blockSeparator: '\n' })).toBe(' two \n')
  })

  it('replaces overlapping matches without damaging the text', () => {
    open('<p>aaaaa</p>')
    search('aa')
    editor.commands.replaceEvery('b')
    expect(editor.getText()).toBe('bba')
  })

  it('undoes each replacement as its own step', () => {
    open('<p>x x x x</p>')
    search('x')
    editor.commands.insertContentAt(1, 'typed ')
    editor.commands.replaceCurrent('y')
    editor.commands.replaceCurrent('y')
    editor.commands.replaceEvery('z')
    expect(editor.getText()).toBe('typed y y z z')
    editor.commands.undo()
    expect(editor.getText()).toBe('typed y y x x')
    editor.commands.undo()
    expect(editor.getText()).toBe('typed y x x x')
    editor.commands.undo()
    expect(editor.getText()).toBe('typed x x x x')
    editor.commands.redo()
    expect(editor.getText()).toBe('typed y x x x')
  })

  it('does nothing without a match', () => {
    open('<p>text</p>')
    search('zzz')
    expect(editor.commands.replaceCurrent('y')).toBe(false)
    expect(editor.commands.replaceEvery('y')).toBe(false)
    expect(editor.getText()).toBe('text')
  })
})
