import { describe, expect, it } from 'vitest'
import type { Element } from 'hast'
import {
  commentMarkdownFileUriUrlTransform,
  commentMarkdownUrlTransform
} from './comment-markdown-sanitize'

const anchor: Element = { type: 'element', tagName: 'a', properties: {}, children: [] }

describe('chat link URL transform', () => {
  it('keeps orca://pull links in chat and strips every other orca: link', () => {
    expect(commentMarkdownFileUriUrlTransform('orca://pull/a/b/1/files', 'href', anchor)).toBe(
      'orca://pull/a/b/1/files'
    )
    for (const other of ['orca://pair?code=x', 'orca://bot/abc', 'orca://pull/a/b']) {
      expect(commentMarkdownFileUriUrlTransform(other, 'href', anchor)).toBe('')
    }
  })

  it('leaves github.com links exactly as written', () => {
    const url = 'https://github.com/stablyai/orca/pull/42/files'
    expect(commentMarkdownFileUriUrlTransform(url, 'href', anchor)).toBe(url)
    expect(commentMarkdownUrlTransform(url, 'href', anchor)).toBe(url)
  })

  it('strips orca://pull outside chat surfaces', () => {
    expect(commentMarkdownUrlTransform('orca://pull/a/b/1', 'href', anchor)).toBe('')
  })
})
