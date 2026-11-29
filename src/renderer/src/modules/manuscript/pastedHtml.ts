const ATTRIBUTES = String.raw`(?:(?:[\s/]+|(?<=["']))[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*[\s/]*>`
const TOKEN = new RegExp(
  [
    String.raw`<!--[\s\S]*?(?:-->|$)`,
    String.raw`(<style(?=[\s/>])${ATTRIBUTES}[\s\S]*?(?:<\/style\s*>|$))`,
    String.raw`(<[a-z][^\s/<>]*${ATTRIBUTES})`
  ].join('|'),
  'gi'
)
const ATTRIBUTE = /([^\s"'<>/=]+)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?/g
const HELD = 'data-pasted-style'
const KEEPS_LINES = /^(pre|pre-wrap|pre-line|break-spaces|preserve|preserve-breaks)\b/
const KEEPS_SPACES = /^(pre|pre-wrap|break-spaces|preserve)(\s|$|!)/
const HARD_SPACE = '\u00a0'

function holdStyles(tag: string): string {
  return tag.replace(ATTRIBUTE, (whole, name: string, value = '') =>
    name.toLowerCase() === 'style' ? `${HELD}${value}` : whole
  )
}

function declarations(style: string): Map<string, string> {
  return new Map(
    style.split(';').map((declaration): [string, string] => {
      const [name, ...value] = declaration.split(':')
      return [name.trim().toLowerCase(), value.join(':').trim().toLowerCase()]
    })
  )
}

function wrapContents(element: Element, tag: string): void {
  const wrapper = element.ownerDocument.createElement(tag)
  wrapper.append(...element.childNodes)
  element.append(wrapper)
}

function hardSpaces(line: string): string {
  return line
    .replace(/\t/g, HARD_SPACE.repeat(4))
    .replace(/^ +/, (run) => HARD_SPACE.repeat(run.length))
    .replace(/ {2,}/g, (run) => `${HARD_SPACE.repeat(run.length - 1)} `)
}

function textNodes(root: Node): Text[] {
  return [...root.childNodes].flatMap((child) =>
    child.nodeType === Node.TEXT_NODE ? [child as Text] : textNodes(child)
  )
}

function keepWhitespace(element: Element, spaces: boolean): void {
  const owner = element.ownerDocument
  for (const text of textNodes(element)) {
    const pieces = text.data.split(/\r\n|\r|\n/).flatMap((line, index) => {
      const kept = owner.createTextNode(spaces ? hardSpaces(line) : line)
      return index === 0 ? [kept] : [owner.createElement('br'), kept]
    })
    text.replaceWith(...pieces)
  }
}

function applyStyle(element: Element): void {
  const style = declarations(element.getAttribute(HELD) ?? '')
  element.removeAttribute(HELD)
  const weight = style.get('font-weight') ?? ''
  const bold = /^(bold|bolder|[6-9]00)/.test(weight)
  const decoration = `${style.get('text-decoration') ?? ''} ${style.get('text-decoration-line') ?? ''}`
  const align = style.get('text-align')
  const space = style.get('white-space') ?? style.get('white-space-collapse') ?? ''

  if (element.matches('p, h1, h2, h3')) {
    if (align === 'center' || align === 'justify') element.setAttribute('data-align', align)
  }
  if (KEEPS_LINES.test(space) && !element.matches('pre')) {
    keepWhitespace(element, KEEPS_SPACES.test(space))
  }
  if (element.matches('b, strong')) {
    if (weight && !bold) {
      element.replaceWith(...element.childNodes)
      return
    }
  } else if (bold) wrapContents(element, 'strong')
  if (style.get('font-style') === 'italic') wrapContents(element, 'em')
  if (decoration.includes('underline')) wrapContents(element, 'u')
  if (decoration.includes('line-through')) wrapContents(element, 's')
}

export function cleanPastedHtml(html: string): string {
  const harmless = html.replace(TOKEN, (whole: string, sheet?: string, tag?: string) => {
    if (sheet) return ''
    return tag ? holdStyles(tag) : whole
  })
  const parsed = new DOMParser().parseFromString(harmless, 'text/html')
  for (const element of parsed.body.querySelectorAll(`[${HELD}]`)) applyStyle(element)
  return parsed.body.innerHTML
}
