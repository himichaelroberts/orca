import { useRef } from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { LinkActionPopover } from '@/components/link-actions/LinkActionPopover'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { githubRepoIdentityKey } from '../../../../../../shared/github/repositories/repository-identity-key'
import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'
import { NativeChatLinkClickContext } from '../actions/native-chat-link-click-context'
import { useNativeChatLinkActions } from '../actions/use-native-chat-link-actions'
import type { NativeChatFileLinkContext } from '../actions/native-chat-file-link-context'
import { NativeChatLinkPeekContext } from './native-chat-link-peek-context'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { PullRequestSlideOutHost } from '@/components/pull-request-page/slide-out/PullRequestSlideOutHost'

const repo: Repo = {
  id: 'fixture-repo',
  path: '/fixture/app',
  displayName: 'app',
  badgeColor: '#888888',
  addedAt: 0,
  kind: 'git',
  gitRemoteIdentity: {
    canonicalKey: 'github.com/acme/app',
    remoteName: 'origin',
    remoteUrl: 'https://github.com/acme/app.git'
  }
}
const peek = {
  githubRepo: {
    repo,
    identityKeys: [githubRepoIdentityKey({ owner: 'acme', repo: 'app', host: 'github.com' })],
    referenceRepo: null
  },
  githubRoutingAuthorityKey: null,
  webPreviews: null
}
const fileLinkContext: NativeChatFileLinkContext = {
  worktreeId: 'fixture-repo::/fixture/app',
  worktreePath: '/fixture/app',
  runtimeEnvironmentId: null
}

const TITLES: Record<number, { title: string; state: 'open' | 'merged' }> = {
  4812: { title: 'Show pull request links in chat as titled chips', state: 'open' },
  4790: { title: 'Load a fork’s PR details by slug', state: 'merged' }
}

const CONTENT = [
  'Opened https://github.com/acme/app/pull/4812 for review; it builds on https://github.com/acme/app/pull/4790/files.',
  '',
  'The checks for https://github.com/acme/app/pull/4815/checks have not been read yet.'
].join('\n')

function Chat(): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  const actions = useNativeChatLinkActions(fileLinkContext, rootRef, {
    sessionId: 'fixture',
    isVisible: true
  })
  return (
    <NativeChatLinkClickContext value={actions.onLinkClick}>
      <NativeChatLinkPeekContext value={peek}>
        <div
          ref={rootRef}
          className="native-chat-appearance h-72 p-6 pt-40 text-sm text-chat-foreground"
        >
          <NativeChatMarkdown content={CONTENT} variant="document" />
          <LinkActionPopover
            request={actions.linkActionRequest}
            onClose={actions.closeLinkActions}
          />
        </div>
        <ConfirmationDialogProvider>
          <PullRequestSlideOutHost />
        </ConfirmationDialogProvider>
      </NativeChatLinkPeekContext>
    </NativeChatLinkClickContext>
  )
}

function setup(): void {
  window.api.gh.workItemDetails = async () => ({
    item: {
      id: 'pr-4812',
      type: 'pr',
      number: 4812,
      title: TITLES[4812].title,
      state: 'open',
      url: 'https://github.com/acme/app/pull/4812',
      labels: [],
      updatedAt: '2026-12-16T12:00:00Z',
      author: 'octocat',
      branchName: 'feature/pr-chips',
      baseRefName: 'main'
    },
    body: 'Draws pull request links in chat as titled chips.',
    comments: [],
    checks: [],
    files: [],
    participants: []
  })
  window.api.gh.workItemByOwnerRepo = async ({ number }) => {
    const known = TITLES[number]
    // 4815 never answers, so its chip keeps the repo name.
    return known
      ? {
          id: `pr-${number}`,
          type: 'pr',
          number,
          title: known.title,
          state: known.state,
          url: `https://github.com/acme/app/pull/${number}`,
          labels: [],
          updatedAt: '2026-12-16T12:00:00Z',
          author: 'octocat'
        }
      : new Promise(() => {})
  }
}

const store = { repos: [repo] }

export const chips = defineFixture({
  width: 640,
  store,
  setup,
  render: () => <Chat />,
  interact: async () => {
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})

export const menu = defineFixture({
  width: 640,
  store,
  setup,
  render: () => <Chat />,
  interact: async (frame) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    const chip = frame.querySelector('[data-native-chat-pr-chip]')
    const link = chip?.closest('a')
    if (!link) {
      throw new Error('Missing PR chip')
    }
    link.click()
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})

export const card = defineFixture({
  width: 640,
  store,
  setup,
  render: () => <Chat />,
  interact: async (frame) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    const link = frame.querySelector('[data-native-chat-pr-chip]')?.closest('a')
    if (!link) {
      throw new Error('Missing PR chip')
    }
    link.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', buttons: 0 })
    )
    link.dispatchEvent(
      new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse', buttons: 0 })
    )
    await new Promise((resolve) => setTimeout(resolve, 700))
  }
})

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function hoverCardOpenInOrca(frame: HTMLElement): Promise<void> {
  await card.interact?.(frame)
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === 'Open in Orca'
  )
  if (!button) {
    throw new Error('Missing the card’s Open in Orca')
  }
  button.click()
  await wait(700)
}

// Open in Orca from the hover card slides the PR out over the chat; the card does not stay on top.
export const cardOpensSlideOut = defineFixture({
  width: 1100,
  store,
  setup,
  render: () => <Chat />,
  interact: hoverCardOpenInOrca
})

// Esc closes only the panel: focus sits in it, not on the chat behind.
export const slideOutEscape = defineFixture({
  width: 1100,
  store,
  setup,
  render: () => <Chat />,
  interact: async (frame) => {
    await hoverCardOpenInOrca(frame)
    const panel = document.querySelector('[data-slot="sheet-content"]')
    if (!panel?.contains(document.activeElement)) {
      throw new Error('Focus is not in the slide-out')
    }
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    await wait(500)
    if (document.querySelector('[data-slot="sheet-content"]')) {
      throw new Error('Esc left the slide-out open')
    }
  }
})

// Open in Orca from the click popover's rows.
export const menuOpensSlideOut = defineFixture({
  width: 1100,
  store,
  setup,
  render: () => <Chat />,
  interact: async (frame) => {
    await menu.interact?.(frame)
    const row = [...document.querySelectorAll('[role="menuitem"], button')].find(
      (candidate) => candidate.textContent?.trim() === 'Open in Orca'
    )
    if (!(row instanceof HTMLElement)) {
      throw new Error('Missing the popover’s Open in Orca')
    }
    row.click()
    await wait(700)
  }
})
