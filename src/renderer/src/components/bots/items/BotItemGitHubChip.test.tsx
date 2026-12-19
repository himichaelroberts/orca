// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { NativeChatLinkClickContext } from '@/components/native-chat/links/actions/native-chat-link-click-context'
import type { BotItemGitHubRow } from '../../../../../shared/bots/bot-item-link-rows'
import { BotItemGitHubChip } from './BotItemGitHubChip'

afterEach(cleanup)

function row(type: BotItemGitHubRow['type'], number: number): BotItemGitHubRow {
  return {
    kind: 'github',
    key: `${type}-${number}`,
    type,
    url: `https://github.com/acme/api/${type === 'pr' ? 'pull' : 'issues'}/${number}`,
    repo: 'acme/api',
    number,
    title: `${type} ${number}`,
    state: null,
    checks: null,
    checkedAt: null,
    worktreeId: null,
    showRepo: false
  }
}

it("opens an item header's PR in Orca on a plain click; modifier clicks and issues keep the web link", () => {
  const onLinkClick = vi.fn<CommentMarkdownLinkClickHandler>((event) => event.preventDefault())
  render(
    <TooltipProvider>
      <NativeChatLinkClickContext value={onLinkClick}>
        <BotItemGitHubChip row={row('pr', 7)} visible={false} />
        <BotItemGitHubChip row={row('issue', 8)} visible={false} />
      </NativeChatLinkClickContext>
    </TooltipProvider>
  )
  const pr = screen.getByText('pr 7')
  fireEvent.click(pr)
  fireEvent.click(pr, { shiftKey: true })
  fireEvent.click(pr, { metaKey: true })
  fireEvent.click(screen.getByText('issue 8'))
  expect(onLinkClick.mock.calls.map((call) => call[1])).toEqual([
    'orca://pull/acme/api/7',
    'https://github.com/acme/api/pull/7',
    'https://github.com/acme/api/pull/7',
    'https://github.com/acme/api/issues/8'
  ])
})
