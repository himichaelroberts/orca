import { afterEach, expect, it, vi } from 'vitest'
import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
import { nativeChatLinkActions } from './native-chat-link-target-actions'
import { handleNativeChatWebLink } from './native-chat-web-link-actions'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'

const open = vi.hoisted(() => ({
  opened: false,
  deepLink: vi.fn(),
  slideOut: vi.fn(),
  toast: vi.fn()
}))
vi.mock('@/lib/work-items/github/pull-request-deep-link-open', () => ({
  openPullRequestDeepLink: (...args: unknown[]) => {
    open.deepLink(...args)
    return open.opened
  },
  showUnresolvedPullRequestToast: open.toast
}))
vi.mock('@/components/pull-request-page/slide-out/pull-request-slide-out-store', () => ({
  openPullRequestSlideOut: (...args: unknown[]) => {
    open.slideOut(...args)
    return open.opened
  }
}))

const context: NativeChatFileLinkContext = {
  worktreeId: 'repo-1::/tmp/wt',
  worktreePath: '/tmp/wt',
  runtimeEnvironmentId: null
}

const labels = (actions: ReturnType<typeof nativeChatLinkActions>) =>
  actions
    ? [actions.primary, actions.alternate, ...(actions.secondaryActions ?? [])]
        .filter(Boolean)
        .map((action) => action!.label)
    : []

afterEach(() => {
  open.opened = false
  open.deepLink.mockReset()
  open.slideOut.mockReset()
  open.toast.mockReset()
})

it("right-click on a github.com PR keeps the browser first and adds Orca's PR page", () => {
  const actions = nativeChatLinkActions('https://github.com/acme/app/pull/12/files', context)
  expect(actions?.destination).toBe('https://github.com/acme/app/pull/12/files')
  expect(actions?.primary.label).not.toBe('Open in Orca')
  expect(labels(actions)).toContain('Open in Orca')
  expect(
    labels(nativeChatLinkActions('https://github.com/acme/app/issues/12', context))
  ).not.toContain('Open in Orca')
})

it("right-click on an orca://pull link opens Orca's PR page first and keeps the browser", () => {
  const actions = nativeChatLinkActions('orca://pull/acme/app/12/checks', context)
  expect(actions?.destination).toBe('orca://pull/acme/app/12/checks')
  expect(actions?.primary.label).toBe('Open in Orca')
  expect(labels(actions).slice(1)).toContain('System Browser')
})

it("Open in Orca slides the PR's tab out over the chat, and explains a miss with a toast that offers GitHub", () => {
  const action = nativeChatLinkActions(
    'https://github.com/acme/app/pull/12/checks',
    context
  )?.secondaryActions?.find((row) => row.label === 'Open in Orca')
  open.opened = true
  void action?.run()
  expect(open.slideOut).toHaveBeenCalledWith(
    expect.anything(),
    { owner: 'acme', repo: 'app', number: 12, tab: 'checks' },
    expect.objectContaining({ repoId: 'repo-1' })
  )
  expect(open.deepLink).not.toHaveBeenCalled()
  expect(open.toast).not.toHaveBeenCalled()
  open.opened = false
  void action?.run()
  expect(open.toast).toHaveBeenCalledWith({ owner: 'acme', repo: 'app', number: 12, tab: 'checks' })
})

it('the click popover lists the leading row before its own and keeps the browser rows', () => {
  const requests: LinkActionRequest[] = []
  const leading = { label: 'Open in Orca', run: vi.fn() }
  handleNativeChatWebLink(
    {
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      clientX: 0,
      clientY: 0,
      button: 0,
      preventDefault: () => {}
    },
    'https://github.com/acme/app/pull/12',
    {
      worktreeId: context.worktreeId,
      sourceOwner: { kind: 'unknown' },
      destinations: { primary: 'system' },
      actionsEnabled: true,
      leadingSecondaryActions: [leading],
      restoreFocus: () => {},
      request: (request) => requests.push(request)
    }
  )
  expect(requests[0]?.primary.label).toBe('System Browser')
  expect(requests[0]?.secondaryActions?.[0]).toBe(leading)
})
