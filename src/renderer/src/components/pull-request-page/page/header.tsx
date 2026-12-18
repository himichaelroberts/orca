import React from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  Copy,
  ExternalLink,
  FolderKanban,
  GitPullRequestClosed,
  MessageSquareText,
  Maximize2,
  MoreHorizontal,
  Plus,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { GitHubUserAvatar } from '@/components/github/github-user-avatar'
import { parseGitHubItemRepository as parseOwnerRepoFromItemUrl } from '../../../../../shared/github/work-items/work-item-target'
import { formatRelativeTime, getStateLabel } from '@/components/github/work-item-state-presentation'
import { cn } from '@/lib/class-names'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'
import { getSolidStateTone } from '../presentation/state-badge'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type { PullRequestStateActions } from '../actions/pull-request-state-actions'

const branchChip =
  'min-w-0 truncate rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[12px] text-foreground'

export function PullRequestPageHeader({
  workItem,
  displayWorkItem,
  backLabel,
  onClose,
  onOpenFullPage,
  onCopyLink,
  hasAttachedWorkspace,
  attachedWorkspaceLabel,
  localState,
  Icon,
  stateActions,
  onOpenOrUsePR,
  onUseWorkItem,
  onSubmitReview
}: {
  workItem: GitHubWorkItem
  displayWorkItem: GitHubWorkItem | null
  backLabel: string
  onClose: () => void
  /** Set in the slide-out panel: a close X on the right replaces the back chevron, beside Open full page. */
  onOpenFullPage?: () => void
  onCopyLink: () => void
  hasAttachedWorkspace: boolean
  attachedWorkspaceLabel: string | null
  localState: GitHubWorkItem['state']
  Icon: React.ComponentType<{ className?: string }>
  stateActions: PullRequestStateActions
  onOpenOrUsePR: () => void
  onUseWorkItem: () => void
  /** Set when this desktop can submit the review itself; otherwise Review opens GitHub. */
  onSubmitReview?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const ownerRepo = parseOwnerRepoFromItemUrl(workItem.url)
  // Why: an item opened from a bare link has placeholder fields until details arrive.
  const shownItem = displayWorkItem ?? workItem
  const headBranch = shownItem.branchName
  const baseBranch = shownItem.baseRefName
  const stateBadgeItem = { ...workItem, state: localState }
  const workspaceLabel = hasAttachedWorkspace
    ? t('auto.components.PullRequestPage.c9e7094a7b', 'Resume workspace')
    : t('auto.components.PullRequestPage.71a3c0f9d2', 'Start workspace')
  const workspaceActionLabel = hasAttachedWorkspace
    ? t('auto.components.PullRequestPage.a459866967', 'Resume workspace attached to PR')
    : t('auto.components.PullRequestPage.25690a3855', 'Start workspace from PR')
  const canReview =
    (localState === 'open' || localState === 'draft') && /^https?:\/\//i.test(workItem.url)
  const reviewUrl = `${workItem.url.replace(/\/$/, '')}/files`
  const reviewOnGitHubLabel = t(
    'auto.components.PullRequestPage.reviewOnGitHub',
    'Review on GitHub'
  )
  const submitReviewLabel = t('auto.components.PullRequestPage.submitReview.title', 'Submit review')
  const canClose = localState !== 'closed' && stateActions.canMutateState

  return (
    <div className="flex-none border-b border-border/60">
      <div className="flex h-11 min-w-0 items-center gap-2 px-6 text-[13px] text-muted-foreground">
        {onOpenFullPage ? null : (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-toolbar"
                className="-ml-1.5"
                onClick={onClose}
                aria-label={backLabel}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {backLabel}
            </TooltipContent>
          </Tooltip>
        )}
        {ownerRepo ? (
          <>
            <span className="min-w-0 truncate @max-lg:hidden">
              {ownerRepo.owner}
              <span className="mx-1 text-muted-foreground/40">/</span>
              <span className="text-foreground">{ownerRepo.repo}</span>
            </span>
            <span className="text-muted-foreground/40 @max-lg:hidden">·</span>
          </>
        ) : null}
        <span className="shrink-0 font-mono">#{workItem.number}</span>
        <span className="min-w-0 flex-1" />
        {/* Why: where this desktop cannot submit (web, paired runtime, no local repo), Review opens GitHub instead. */}
        {canReview ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="toolbar"
                onClick={(event) =>
                  onSubmitReview
                    ? onSubmitReview()
                    : openAppHttpLink(reviewUrl, { event, destination: 'system' })
                }
                aria-label={onSubmitReview ? submitReviewLabel : reviewOnGitHubLabel}
              >
                <MessageSquareText className="size-3.5" />
                <span className="@max-lg:hidden">
                  {t('auto.components.PullRequestPage.review', 'Review')}
                </span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {onSubmitReview ? submitReviewLabel : reviewOnGitHubLabel}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {/* Why: the status strip holds the page's one primary action, so these header actions stay outline. */}
        <Button
          type="button"
          variant="outline"
          size="toolbar"
          className="@max-lg:hidden"
          onClick={onOpenOrUsePR}
          aria-label={workspaceActionLabel}
        >
          <ArrowRight className="size-3.5" />
          {workspaceLabel}
        </Button>
        {/* Why: at narrow widths the label drops; a workspace icon so it cannot read as "next pull request". */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-toolbar"
              className="hidden @max-lg:inline-flex"
              onClick={onOpenOrUsePR}
              aria-label={workspaceActionLabel}
            >
              <FolderKanban className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {workspaceLabel}
          </TooltipContent>
        </Tooltip>
        {onOpenFullPage ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-toolbar"
                onClick={onOpenFullPage}
                aria-label={t('pullRequestSlideOut.openFullPage', 'Open full page')}
              >
                <Maximize2 className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {t('pullRequestSlideOut.openFullPage', 'Open full page')}
            </TooltipContent>
          </Tooltip>
        ) : null}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-toolbar"
              className={cn(!onOpenFullPage && '-mr-1.5')}
              aria-label={t('auto.components.PullRequestPage.moreActions', 'More actions')}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {hasAttachedWorkspace ? (
              <DropdownMenuItem onSelect={onUseWorkItem}>
                <Plus className="size-4" />
                {t('auto.components.PullRequestPage.1a2570e18e', 'Start new workspace')}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={onCopyLink}>
              <Copy className="size-4" />
              {t('auto.components.PullRequestPage.347034903a', 'Copy GitHub link')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openAppHttpLink(workItem.url)}>
              <ExternalLink className="size-4" />
              {t('auto.components.PullRequestPage.8ecda455a0', 'Open on GitHub')}
            </DropdownMenuItem>
            {canClose ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={stateActions.statePending}
                  onSelect={() => stateActions.changeState('closed')}
                >
                  <GitPullRequestClosed className="size-4" />
                  {t('auto.components.PullRequestPage.96d013ed28', 'Close pull request')}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {onOpenFullPage ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-toolbar"
                className="-mr-1.5"
                onClick={onClose}
                aria-label={backLabel}
              >
                <X className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {backLabel}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>

      <h1
        className="line-clamp-2 break-words px-6 pt-1 text-[18px] font-semibold leading-snug text-foreground @max-2xl:text-[16px]"
        title={shownItem.title}
      >
        {shownItem.title}
      </h1>
      <div className="flex h-[34px] min-w-0 items-center gap-2.5 overflow-hidden whitespace-nowrap px-6 text-[12px] text-muted-foreground">
        <span
          className={cn(
            'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 font-medium',
            getSolidStateTone(stateBadgeItem)
          )}
        >
          <Icon className="size-3" />
          {getStateLabel(stateBadgeItem, t)}
        </span>
        <span className="flex min-w-0 shrink-[3] items-center gap-1.5 @max-lg:hidden">
          {shownItem.author ? (
            <GitHubUserAvatar
              login={shownItem.author}
              avatarUrl={displayWorkItem?.authorAvatarUrl ?? workItem.authorAvatarUrl}
              className="size-4"
            />
          ) : null}
          <span className="truncate font-medium text-foreground">
            {shownItem.author ?? t('auto.components.PullRequestPage.77d9388fb0', 'unknown')}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          {baseBranch ? (
            <span className={cn(branchChip, 'max-w-[40%] shrink-0')} title={baseBranch}>
              {baseBranch}
            </span>
          ) : (
            <span className="italic">
              {t('auto.components.PullRequestPage.c44b70352b', 'base branch')}
            </span>
          )}
          <ArrowLeft className="size-3.5 shrink-0 text-muted-foreground/70" />
          {headBranch ? (
            <span className={branchChip} title={headBranch}>
              {headBranch}
            </span>
          ) : (
            <span className="italic">
              {t('auto.components.PullRequestPage.00b7b82329', 'head branch')}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1" />
        {attachedWorkspaceLabel ? (
          <span className="inline-flex min-w-0 shrink-[4] items-center gap-1.5 @max-2xl:hidden">
            <FolderKanban className="size-3.5 shrink-0" />
            <span className="truncate">{attachedWorkspaceLabel}</span>
          </span>
        ) : null}
        <span className="shrink-0 @max-2xl:hidden">
          {formatRelativeTime(workItem.updatedAt, intlLocale)}
        </span>
      </div>
    </div>
  )
}
