import { describe, expect, it } from 'vitest'
import {
  isPullRequestChipLabel,
  pullRequestChipDetail,
  pullRequestLinkFromHref
} from './pull-request-chip-link'

describe('pullRequestLinkFromHref', () => {
  it('reads github.com pull URLs, their files and checks pages, and orca://pull links', () => {
    expect(pullRequestLinkFromHref('https://github.com/acme/app/pull/12')).toEqual({
      owner: 'acme',
      repo: 'app',
      number: 12,
      tab: 'conversation'
    })
    expect(pullRequestLinkFromHref('https://github.com/acme/app/pull/12/files')?.tab).toBe('files')
    expect(pullRequestLinkFromHref('https://github.com/acme/app/pull/12/checks')?.tab).toBe(
      'checks'
    )
    expect(pullRequestLinkFromHref('orca://pull/acme/app/12/checks')).toEqual({
      owner: 'acme',
      repo: 'app',
      number: 12,
      tab: 'checks'
    })
  })

  it('leaves issues, other hosts and other URLs alone', () => {
    expect(pullRequestLinkFromHref('https://github.com/acme/app/issues/12')).toBeNull()
    expect(pullRequestLinkFromHref('https://github.example.com/acme/app/pull/12')).toBeNull()
    expect(pullRequestLinkFromHref('https://github.com/acme/app/pulls')).toBeNull()
    expect(pullRequestLinkFromHref('https://example.com/acme/app/pull/12')).toBeNull()
    expect(pullRequestLinkFromHref(undefined)).toBeNull()
  })
})

describe('isPullRequestChipLabel', () => {
  const link = { owner: 'acme', repo: 'app', number: 12 }
  const href = 'https://github.com/acme/app/pull/12'

  it('replaces words that only restate the PR', () => {
    expect(isPullRequestChipLabel(href, href, link)).toBe(true)
    expect(isPullRequestChipLabel(`${href}/`, href, link)).toBe(true)
    expect(isPullRequestChipLabel('#12', href, link)).toBe(true)
    expect(isPullRequestChipLabel('PR #12', href, link)).toBe(true)
    expect(isPullRequestChipLabel('Acme/App#12', href, link)).toBe(true)
  })

  it("keeps the author's own words, and a number that names another PR", () => {
    expect(isPullRequestChipLabel('the fix', href, link)).toBe(false)
    expect(isPullRequestChipLabel('#13', href, link)).toBe(false)
    expect(isPullRequestChipLabel('other/app#12', href, link)).toBe(false)
    expect(isPullRequestChipLabel('', href, link)).toBe(false)
  })
})

it('shows the title once known and the repo until then', () => {
  const link = { owner: 'acme', repo: 'app' }
  expect(pullRequestChipDetail(link, 'Fix login')).toBe('Fix login')
  expect(pullRequestChipDetail(link, null)).toBe('acme/app')
  expect(pullRequestChipDetail(link, '  ')).toBe('acme/app')
})
