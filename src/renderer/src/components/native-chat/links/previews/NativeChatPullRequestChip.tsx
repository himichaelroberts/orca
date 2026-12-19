import { createContext, useContext } from 'react'
import { GitPullRequest } from 'lucide-react'
import { getReviewStateIcon } from '@/components/github/review-state-presentation'
import { useSectionOnScreen } from '@/components/right-sidebar/source-control/panel/section-viewport-presence'
import { getTaskPageGitHubPRIconTone } from '@/components/task-page/github/listing/task-page-github-work-item-status'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { GitHubWorkItem } from '../../../../../../shared/github/work-items/work-item-types'
import type { PullRequestDeepLink } from '../../../../../../shared/github/pull-request-deep-link'
import { pullRequestChipDetail } from '../../../../../../shared/github/pull-request-chip-link'
import { useGitHubLinkPeekItem } from './NativeChatGitHubLinkPeek'
import { usePullRequestPagePrefetch } from './use-pull-request-page-prefetch'

/** False while the text is still arriving: a URL typed out digit by digit must not look up PR #1, #12… */
export const NativeChatPullRequestChipLoadContext = createContext(true)

function prIcon(state: GitHubWorkItem['state'] | null): React.JSX.Element {
  const Icon = (state && getReviewStateIcon(state)) ?? GitPullRequest
  return (
    <Icon
      aria-hidden
      className={cn(
        'size-3.5 shrink-0',
        state ? getTaskPageGitHubPRIconTone({ type: 'pr', state }) : 'text-muted-foreground'
      )}
    />
  )
}

/** A PR link whose words the author chose: drawn as written, and its page prefetched while on screen. */
export function NativeChatPullRequestLinkPrefetch({
  link,
  children
}: {
  link: PullRequestDeepLink
  children: React.ReactNode
}): React.JSX.Element {
  const [ref, onScreen] = useSectionOnScreen('viewport')
  const loadAllowed = useContext(NativeChatPullRequestChipLoadContext)
  const prefetch = usePullRequestPagePrefetch(link, onScreen && loadAllowed)
  return (
    <span
      ref={ref}
      onPointerEnter={prefetch.onPointerEnter}
      onPointerLeave={prefetch.onPointerLeave}
    >
      {children}
    </span>
  )
}

/** What a chat link to a pull request draws inside its anchor: `PR #<n>` and the PR's title, from the
 *  hover card's lookup and cache; its repo until the title arrives, or if it never does. */
export function NativeChatPullRequestChip({
  link,
  githubUrl
}: {
  link: PullRequestDeepLink
  githubUrl: string
}): React.JSX.Element {
  const t = useTranslate()
  const [ref, onScreen] = useSectionOnScreen('viewport')
  const loadAllowed = useContext(NativeChatPullRequestChipLoadContext)
  const item = useGitHubLinkPeekItem(githubUrl, onScreen && loadAllowed)
  const prefetch = usePullRequestPagePrefetch(link, onScreen && loadAllowed)
  const pr = item?.type === 'pr' ? item : null
  const name = t('pullRequestLink.chipName', 'PR #{{number}}', { number: link.number })
  const detail = pullRequestChipDetail(link, pr?.title)
  return (
    // Inline-flex is atomic, so the anchor's underline and break-all stay off the chip.
    <span
      ref={ref}
      data-native-chat-pr-chip=""
      onPointerEnter={prefetch.onPointerEnter}
      onPointerLeave={prefetch.onPointerLeave}
      title={`${name} ${detail}`}
      className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-background px-1.5 align-bottom text-xs leading-5 text-foreground hover:bg-accent"
    >
      {prIcon(pr?.state ?? null)}
      <span className="shrink-0 font-medium tabular-nums">{name}</span>
      <span className={cn('min-w-0 truncate', !pr && 'text-muted-foreground')}>{detail}</span>
    </span>
  )
}
