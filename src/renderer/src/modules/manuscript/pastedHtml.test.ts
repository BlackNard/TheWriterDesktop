import { describe, expect, it } from 'vitest'
import { cleanPastedHtml } from './pastedHtml'

function cleaned(html: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = cleanPastedHtml(html)
  return holder
}

describe('cleanPastedHtml', () => {
  it('leaves no style attributes or style sheets behind', () => {
    const html =
      '<html><head><style>p { color: red }</style></head><body>' +
      '<p style="color: red" class="x">A <span STYLE=\'font-size: 3em\'>B</span> ' +
      '<span title="a > b" style=color:blue>C</span></p></body></html>'
    const result = cleanPastedHtml(html)
    expect(result).not.toMatch(/style/i)
    expect(cleaned(html).textContent).toBe('A B C')
    expect(cleaned(html).querySelector('[title="a > b"]')).not.toBeNull()
  })

  it('copes with attributes written without spaces and with broken tags', () => {
    expect(cleanPastedHtml('<p class="a"style="color:red">x</p>')).not.toMatch(/style/i)
    const started = Date.now()
    cleanPastedHtml(`<p ${'a'.repeat(5000)}< ${'<b '.repeat(2000)}`)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('keeps words that merely mention styles', () => {
    expect(cleaned('<p>Her style="plain" prose</p>').textContent).toBe('Her style="plain" prose')
  })

  it.each<[string, string]>([
    ['font-weight: bold', 'strong'],
    ['font-weight:700', 'strong'],
    ['font-style: italic', 'em'],
    ['text-decoration: underline', 'u'],
    ['text-decoration-line: line-through', 's']
  ])('turns %s into real formatting', (style, tag) => {
    const holder = cleaned(`<p><span style="${style}">word</span></p>`)
    expect(holder.querySelector(tag)?.textContent).toBe('word')
  })

  it('does not make everything bold when a wrapper says its weight is normal', () => {
    const holder = cleaned(
      '<b style="font-weight:normal"><p><span style="font-weight:400">plain</span></p></b>'
    )
    expect(holder.querySelector('b, strong')).toBeNull()
    expect(holder.textContent).toBe('plain')
  })

  it('keeps centred and justified paragraphs', () => {
    const holder = cleaned(
      '<p style="text-align: center">a</p><h2 style="text-align:justify">b</h2><p style="text-align: left">c</p>'
    )
    expect(holder.querySelector('p')).toHaveAttribute('data-align', 'center')
    expect(holder.querySelector('h2')).toHaveAttribute('data-align', 'justify')
    expect(holder.querySelectorAll('p')[1]).not.toHaveAttribute('data-align')
  })

  it('keeps the marker the editor uses for its own copies', () => {
    const holder = cleaned('<p data-pm-slice="1 1 []" data-align="end">x</p>')
    expect(holder.querySelector('p')).toHaveAttribute('data-pm-slice', '1 1 []')
    expect(holder.querySelector('p')).toHaveAttribute('data-align', 'end')
  })
})
