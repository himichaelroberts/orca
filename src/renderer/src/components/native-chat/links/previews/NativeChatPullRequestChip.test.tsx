// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { GitHubWorkItem } from '../../../../../../shared/github/work-items/work-item-types'
import { githubRepoIdentityKey } from '../../../../../../shared/github/repositories/repository-identity-key'
import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'
import { NativeChatLinkPeekContext } from './native-chat-link-peek-context'
import { NativeChatLinkClickContext } from '../actions/native-chat-link-click-context'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { NativeChatGitHubPeekBody } from './NativeChatGitHubLinkPeek'
import { parseGitHubIssueOrPRLink } from '../../../../../../shared/github/repositories/links'

const lookup = vi.hoisted(() => vi.fn())
vi.mock('@/lib/work-items/github/github-work-item-source-lookup', () => ({
  lookupGitHubWorkItemByOwnerRepoForSource: lookup
}))

const repo: Repo = {
  id: 'repo-chip',
  path: '/tmp/repo-chip',
  displayName: 'app',
  badgeColor: '#888888',
  addedAt: 0
}
const peek = {
  githubRepo: {
    repo,
    identityKeys: [githubRepoIdentityKey({ owner: 'acme', repo: 'app', host: 'github.com' })],
    // As in a real chat: bare #N and owner/repo#N become links too, and must not chip.
    referenceRepo: { owner: 'acme', repo: 'app' }
  },
  githubRoutingAuthorityKey: null,
  webPreviews: null
}

function pr(number: number, title: string): GitHubWorkItem {
  return {
    id: `pr-${number}`,
    type: 'pr',
    number,
    title,
    state: 'open',
    url: `https://github.com/acme/app/pull/${number}`,
    labels: [],
    repoId: repo.id,
    updatedAt: '2026-12-01T00:00:00Z',
    author: null
  }
}

function renderChat(
  content: string,
  onLinkClick: CommentMarkdownLinkClickHandler = () => {}
): HTMLElement {
  return render(
    // orca://pull links stay only where the chat can open links.
    <NativeChatLinkClickContext value={onLinkClick}>
      <NativeChatLinkPeekContext value={peek}>
        <NativeChatMarkdown content={content} variant="document" />
      </NativeChatLinkPeekContext>
    </NativeChatLinkClickContext>
  ).container
}

beforeEach(() => {
  useAppStore.setState({ repos: [repo] })
  // Without an observer every chip counts as on screen.
  vi.stubGlobal('IntersectionObserver', undefined)
})

afterEach(() => {
  cleanup()
  lookup.mockReset()
  vi.unstubAllGlobals()
})

it('chips bare PR links in text, and leaves issues, labelled links and code as written', () => {
  lookup.mockResolvedValue(null)
  const container = renderChat(
    [
      'See https://github.com/acme/app/pull/101 and https://github.com/acme/app/pull/102/files',
      'and <https://github.com/acme/app/pull/103/checks> and [PR #104](orca://pull/acme/app/104).',
      'Issue https://github.com/acme/app/issues/105, [the fix](https://github.com/acme/app/pull/106),',
      'refs #109 and acme/app#110,',
      'inline `https://github.com/acme/app/pull/107` and:',
      '',
      '```',
      'https://github.com/acme/app/pull/108',
      '```'
    ].join('\n')
  )
  const chips = [...container.querySelectorAll('a [data-native-chat-pr-chip]')]
  expect(chips.map((chip) => chip.textContent)).toEqual([
    'PR #101acme/app',
    'PR #102acme/app',
    'PR #103acme/app',
    'PR #104acme/app'
  ])
  // The anchors keep the hrefs the text wrote: nothing is rewritten.
  expect(chips.map((chip) => chip.closest('a')?.getAttribute('href'))).toEqual([
    'https://github.com/acme/app/pull/101',
    'https://github.com/acme/app/pull/102/files',
    'https://github.com/acme/app/pull/103/checks',
    'orca://pull/acme/app/104'
  ])
  expect(container.textContent).toContain('the fix')
  expect(container.textContent).toContain('refs #109 and acme/app#110,')
  expect(container.textContent).toContain('https://github.com/acme/app/pull/107')
  expect(container.textContent).toContain('https://github.com/acme/app/pull/108')
})

it("shows the PR's title once read, and reads it once for every chip of that PR", async () => {
  lookup.mockResolvedValue(pr(201, 'Fix the login redirect'))
  renderChat('First https://github.com/acme/app/pull/201')
  await screen.findByText('Fix the login redirect')
  cleanup()
  // Same PR, another message and an orca:// link: painted from the cache without asking again.
  renderChat('Again [#201](orca://pull/acme/app/201)')
  expect(screen.getByText('Fix the login redirect')).toBeTruthy()
  expect(lookup).toHaveBeenCalledTimes(1)
})

it("keeps the repo name when the title can't be read", async () => {
  lookup.mockRejectedValue(new Error('offline'))
  const container = renderChat('See https://github.com/acme/app/pull/301')
  await waitFor(() => expect(lookup).toHaveBeenCalled())
  await Promise.resolve()
  expect(container.querySelector('[data-native-chat-pr-chip]')?.textContent).toBe('PR #301acme/app')
})

it('opens the PR in Orca on a plain click, and hands modifier clicks the github.com URL', () => {
  lookup.mockResolvedValue(null)
  // As the chat's handler does: the anchor itself never navigates.
  const onLinkClick = vi.fn<CommentMarkdownLinkClickHandler>((event) => event.preventDefault())
  const container = renderChat(
    [
      'https://github.com/acme/app/pull/401 https://github.com/acme/app/pull/402/files',
      '[#403](orca://pull/acme/app/403) [the fix](https://github.com/acme/app/pull/404)'
    ].join('\n'),
    onLinkClick
  )
  const anchors = [...container.querySelectorAll('a')]
  const chip = (number: number): HTMLAnchorElement => {
    const anchor = anchors.find((a) => a.textContent?.startsWith(`PR #${number}`))
    if (!anchor) {
      throw new Error(`Missing chip ${number}`)
    }
    return anchor
  }
  const hrefs = (): (string | undefined)[] => onLinkClick.mock.calls.map((call) => call[1])

  fireEvent.click(chip(401))
  fireEvent.click(chip(402))
  fireEvent.click(chip(403))
  expect(hrefs()).toEqual([
    'orca://pull/acme/app/401',
    'orca://pull/acme/app/402/files',
    'orca://pull/acme/app/403'
  ])

  onLinkClick.mockClear()
  fireEvent.click(chip(401), { shiftKey: true })
  fireEvent.click(chip(403), { shiftKey: true })
  fireEvent.click(chip(402), { metaKey: true })
  fireEvent.click(chip(403), { ctrlKey: true })
  expect(hrefs()).toEqual([
    'https://github.com/acme/app/pull/401',
    'https://github.com/acme/app/pull/403',
    'https://github.com/acme/app/pull/402/files',
    'https://github.com/acme/app/pull/403'
  ])

  // A labelled PR link is not a chip: its click is the link as written.
  onLinkClick.mockClear()
  const labelled = anchors.find((a) => a.textContent === 'the fix')
  fireEvent.click(labelled!)
  expect(hrefs()).toEqual(['https://github.com/acme/app/pull/404'])
})

it("shows a PR's details in its hover card, with no Open in Orca button", async () => {
  lookup.mockResolvedValue({ ...pr(501, 'Speed up the build'), author: 'octocat' })
  const link = parseGitHubIssueOrPRLink('https://github.com/acme/app/pull/501')
  if (!link) {
    throw new Error('Unparsed PR link')
  }
  render(
    <NativeChatLinkClickContext value={() => {}}>
      <NativeChatLinkPeekContext value={peek}>
        <NativeChatGitHubPeekBody source={{ kind: 'repo', repo }} link={link} />
      </NativeChatLinkPeekContext>
    </NativeChatLinkClickContext>
  )
  await screen.findByText('Speed up the build')
  expect(screen.getByText('acme/app')).toBeTruthy()
  expect(screen.getByText('#501')).toBeTruthy()
  expect(screen.getByText('octocat')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Open in Orca' })).toBeNull()
})
