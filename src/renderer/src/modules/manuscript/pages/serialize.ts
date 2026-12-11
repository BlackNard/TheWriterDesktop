import { DOMSerializer, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model'

const EMPTY_TEXTBLOCKS = 'p, h1, h2, h3, pre code'

export function addTrailingBreaks(root: ParentNode): void {
  for (const element of root.querySelectorAll(EMPTY_TEXTBLOCKS)) {
    const last = element.lastChild
    if (!last || last.nodeName === 'BR') {
      element.appendChild(element.ownerDocument.createElement('br'))
    }
  }
}

export function serializeBlock(serializer: DOMSerializer, node: ProseMirrorNode): HTMLElement {
  const holder = document.createElement('div')
  holder.appendChild(serializer.serializeNode(node))
  addTrailingBreaks(holder)
  return holder.firstElementChild as HTMLElement
}

export function serializerFor(schema: Schema): DOMSerializer {
  return DOMSerializer.fromSchema(schema)
}
