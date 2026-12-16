import { describe, expect, it } from 'vitest'
import {
  formatPullRequestDeepLink,
  parsePullRequestDeepLink,
  pullRequestDeepLinkFromGitHubUrl,
  pullRequestDeepLinkGitHubUrl
} from './pull-request-deep-link'

describe('orca://pull deep links', () => {
  it.each([
    ['orca://pull/himichaelroberts/orca/4', 'conversation'],
    ['orca://pull/himichaelroberts/orca/4/', 'conversation'],
    ['orca://pull/himichaelroberts/orca/4/files', 'files'],
    ['orca://pull/himichaelroberts/orca/4/checks', 'checks']
  ])('reads %s and writes it back canonically', (value, tab) => {
    const link = parsePullRequestDeepLink(value)
    expect(link).toEqual({ owner: 'himichaelroberts', repo: 'orca', number: 4, tab })
    expect(parsePullRequestDeepLink(formatPullRequestDeepLink(link!))).toEqual(link)
  })

  it.each([
    'orca://pull/himichaelroberts/orca',
    'orca://pull/himichaelroberts/orca/0',
    'orca://pull/himichaelroberts/orca/4/commits',
    'orca://pull/himichaelroberts/orca/4/files/extra',
    'orca://pull/../orca/4',
    'orca://pull/own%2Fer/orca/4',
    'orca://pulls/himichaelroberts/orca/4',
    'orca://bot/abc',
    'https://github.com/himichaelroberts/orca/pull/4',
    'not a url'
  ])('rejects %s', (value) => {
    expect(parsePullRequestDeepLink(value)).toBeNull()
  })

  it('maps github.com PR URLs to links and back, and leaves other hosts alone', () => {
    expect(
      pullRequestDeepLinkFromGitHubUrl('https://github.com/stablyai/orca/pull/42/changes#diff-1')
    ).toEqual({ owner: 'stablyai', repo: 'orca', number: 42, tab: 'files' })
    expect(
      pullRequestDeepLinkGitHubUrl({ owner: 'stablyai', repo: 'orca', number: 42, tab: 'checks' })
    ).toBe('https://github.com/stablyai/orca/pull/42/checks')
    expect(pullRequestDeepLinkFromGitHubUrl('https://github.example.com/a/b/pull/1')).toBeNull()
    expect(pullRequestDeepLinkFromGitHubUrl('https://github.com/a/b/issues/1')).toBeNull()
  })
})
