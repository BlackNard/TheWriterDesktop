const STYLE_SHEET = /<style\b[\s\S]*?(<\/style\s*>|$)/gi
const START_TAG =
  /<[a-z][^\s/<>]*(?:(?:[\s/]+|(?<=["']))[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*[\s/]*>/gi
const ATTRIBUTE = /([^\s"'<>/=]+)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?/g
const HELD = 'data-pasted-style'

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

function applyStyle(element: Element): void {
  const style = declarations(element.getAttribute(HELD) ?? '')
  element.removeAttribute(HELD)
  const weight = style.get('font-weight') ?? ''
  const bold = /^(bold|bolder|[6-9]00)/.test(weight)
  const decoration = `${style.get('text-decoration') ?? ''} ${style.get('text-decoration-line') ?? ''}`
  const align = style.get('text-align')

  if (element.matches('p, h1, h2, h3')) {
    if (align === 'center' || align === 'justify') element.setAttribute('data-align', align)
  }
  if (element.matches('b, strong')) {
    if (weight && !bold) element.replaceWith(...element.childNodes)
  } else if (bold) wrapContents(element, 'strong')
  if (style.get('font-style') === 'italic') wrapContents(element, 'em')
  if (decoration.includes('underline')) wrapContents(element, 'u')
  if (decoration.includes('line-through')) wrapContents(element, 's')
}

export function cleanPastedHtml(html: string): string {
  const harmless = html.replace(STYLE_SHEET, '').replace(START_TAG, holdStyles)
  const parsed = new DOMParser().parseFromString(harmless, 'text/html')
  for (const element of parsed.body.querySelectorAll(`[${HELD}]`)) applyStyle(element)
  return parsed.body.innerHTML
}
