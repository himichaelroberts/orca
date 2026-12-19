import { Children, isValidElement, type ReactNode } from 'react'
import type { ElementContent } from 'hast'

export type MarkdownElementProps = { node?: { tagName: string }; children?: ReactNode }

/** The link's words, or null when it holds anything but text (an image, code, emphasis). */
export function plainLinkText(
  node: { children: readonly ElementContent[] } | undefined
): string | null {
  let text = ''
  for (const child of node?.children ?? []) {
    if (child.type !== 'text') {
      return null
    }
    text += child.value
  }
  return text
}

export function containsImage(children: ReactNode): boolean {
  return Children.toArray(children).some(
    (child) =>
      isValidElement<MarkdownElementProps>(child) &&
      (child.props.node?.tagName === 'img' || containsImage(child.props.children))
  )
}
