import React from 'react'
import { Check, ExternalLink, LoaderCircle, RotateCw, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ReviewerAvatar } from '@/components/github/work-item-state-presentation'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useTranslate } from '@/i18n/use-translate'
import type {
  GitHubPRPendingReviewerRow,
  GitHubPRPrimaryReviewer,
  GitHubPRReviewHistoryRow
} from '../../../../../shared/github/pull-requests/pr-reviewer-display'

export type ReviewerRowRequestState =
  | { status: 'requesting' }
  | { status: 'requested' }
  | { status: 'error'; message: string }

export type ReviewerRequestControls = {
  /** Why the panel can't request reviews; null when requests are allowed (or not known to be refused). */
  unavailableReason: string | null
  pullRequestUrl: string | null
  submitting: boolean
  rowState: (login: string) => ReviewerRowRequestState | undefined
  onRequest: (login: string) => void
  onRemove: (login: string) => void
}

const SECTION_LABEL = 'mb-1.5 text-[11px] font-medium text-muted-foreground'

function ReviewerIdentity({
  reviewer,
  isTeam,
  detail
}: {
  reviewer: GitHubPRPrimaryReviewer
  isTeam?: boolean
  detail?: React.ReactNode
}): React.JSX.Element {
  return (
    <>
      {isTeam ? (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Users className="size-3.5" aria-hidden />
        </span>
      ) : (
        <ReviewerAvatar login={reviewer.login} avatarUrl={reviewer.avatarUrl} />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-foreground">{reviewer.login}</div>
        {detail ? (
          <div className="truncate text-[11px] text-muted-foreground">{detail}</div>
        ) : reviewer.name ? (
          <div className="truncate text-[11px] text-muted-foreground">{reviewer.name}</div>
        ) : null}
      </div>
    </>
  )
}

function RequestedMark({ label }: { label: string }): React.JSX.Element {
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
      <Check className="size-3 text-status-success" aria-hidden />
      {label}
    </span>
  )
}

function RequestButton({
  login,
  kind,
  controls
}: {
  login: string
  kind: 'request' | 're-request'
  controls: ReviewerRequestControls
}): React.JSX.Element | null {
  const t = useTranslate()
  const state = controls.rowState(login)
  if (state?.status === 'requested') {
    return (
      <RequestedMark
        label={t('auto.components.PullRequestPage.reviewers.requested', 'Requested')}
      />
    )
  }
  if (controls.unavailableReason) {
    return null
  }
  const requesting = state?.status === 'requesting'
  const failed = state?.status === 'error'
  const label = requesting
    ? t('auto.components.PullRequestPage.reviewers.requesting', 'Requesting…')
    : failed
      ? t('auto.components.PullRequestPage.reviewers.retry', 'Retry')
      : kind === 're-request'
        ? t('auto.components.PullRequestPage.reviewers.reRequest', 'Re-request')
        : t('auto.components.PullRequestPage.reviewers.request', 'Request')
  const accessibleLabel = requesting
    ? t(
        'auto.components.PullRequestPage.reviewers.requestingFrom',
        'Requesting review from {{login}}',
        {
          login
        }
      )
    : kind === 're-request'
      ? t(
          'auto.components.PullRequestPage.reviewers.reRequestFrom',
          'Re-request review from {{login}}',
          {
            login
          }
        )
      : t(
          'auto.components.PullRequestPage.reviewers.requestFrom',
          'Request review from {{login}}',
          {
            login
          }
        )
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      className="shrink-0"
      disabled={controls.submitting}
      aria-busy={requesting || undefined}
      aria-label={accessibleLabel}
      onClick={() => controls.onRequest(login)}
    >
      {requesting ? (
        <LoaderCircle className="size-3 animate-spin" aria-hidden />
      ) : kind === 're-request' || failed ? (
        <RotateCw className="size-3" aria-hidden />
      ) : null}
      {label}
    </Button>
  )
}

function RowError({ login, controls }: { login: string; controls: ReviewerRequestControls }) {
  const state = controls.rowState(login)
  // Why: once the panel says why requests are unavailable, a per-row copy only repeats it.
  if (state?.status !== 'error' || controls.unavailableReason) {
    return null
  }
  return (
    <div role="alert" className="ml-8 text-[11px] leading-4 text-destructive">
      {state.message}
    </div>
  )
}

function RemoveButton({
  login,
  controls
}: {
  login: string
  controls: ReviewerRequestControls
}): React.JSX.Element | null {
  const t = useTranslate()
  if (controls.unavailableReason) {
    return null
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-6 shrink-0 text-muted-foreground hover:text-foreground"
          disabled={controls.submitting}
          aria-label={t(
            'auto.components.PullRequestPage.ae9a38fd4a',
            'Remove reviewer {{value0}}',
            {
              value0: login
            }
          )}
          onClick={() => controls.onRemove(login)}
        >
          <X className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {t('auto.components.PullRequestPage.7f964a365a', 'Remove reviewer')}
      </TooltipContent>
    </Tooltip>
  )
}

export function ReviewerUnavailableNote({
  reason,
  pullRequestUrl
}: {
  reason: string
  pullRequestUrl: string | null
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col items-start gap-1 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-[11px] leading-4 text-muted-foreground">
      <span>{reason}</span>
      {pullRequestUrl ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="-ml-2"
          onClick={(event) => openAppHttpLink(pullRequestUrl, { event })}
        >
          {t('auto.components.PullRequestPage.1b14d0a69c', 'Open in GitHub')}
          <ExternalLink className="size-3" aria-hidden />
        </Button>
      ) : null}
    </div>
  )
}

export function ReviewerSections({
  pending,
  history,
  removed,
  controls
}: {
  pending: GitHubPRPendingReviewerRow[]
  history: GitHubPRReviewHistoryRow[]
  /** Removed in this session, kept so the request can be made again here. */
  removed: GitHubPRPendingReviewerRow[]
  controls: ReviewerRequestControls
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className={SECTION_LABEL}>
          {t('auto.components.PullRequestPage.reviewers.awaiting', 'Awaiting review')}
        </div>
        {pending.length === 0 ? (
          <div className="py-1 text-[12px] text-muted-foreground">
            {t(
              'auto.components.PullRequestPage.reviewers.noneAwaiting',
              'No open review requests.'
            )}
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {pending.map((reviewer) => (
              <li key={reviewer.login} className="flex min-w-0 items-center gap-2">
                <ReviewerIdentity reviewer={reviewer} isTeam={reviewer.isTeam} />
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {reviewer.hasReviewed
                    ? t('auto.components.PullRequestPage.reviewers.reRequested', 'Re-requested')
                    : t('auto.components.PullRequestPage.reviewers.requested', 'Requested')}
                </span>
                <RemoveButton login={reviewer.login} controls={controls} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {removed.length > 0 ? (
        <div>
          <div className={SECTION_LABEL}>
            {t('auto.components.PullRequestPage.reviewers.removed', 'Removed')}
          </div>
          <ul className="flex flex-col gap-2">
            {removed.map((reviewer) => (
              <li key={reviewer.login} className="flex flex-col gap-1">
                <div className="flex min-w-0 items-center gap-2">
                  <ReviewerIdentity reviewer={reviewer} isTeam={reviewer.isTeam} />
                  <RequestButton
                    login={reviewer.login}
                    kind={reviewer.hasReviewed ? 're-request' : 'request'}
                    controls={controls}
                  />
                </div>
                <RowError login={reviewer.login} controls={controls} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {history.length > 0 ? (
        <div>
          <div className={SECTION_LABEL}>
            {t('auto.components.PullRequestPage.reviewers.history', 'Review history')}
          </div>
          <ul className="flex flex-col gap-2">
            {history.map((review) => (
              <li key={review.login} className="flex flex-col gap-1">
                <div className="flex min-w-0 items-center gap-2">
                  <ReviewerIdentity
                    reviewer={review}
                    detail={
                      review.onOlderCommit && review.commitOid ? (
                        <span
                          title={t(
                            'auto.components.PullRequestPage.reviewers.reviewedCommit',
                            'Reviewed commit {{sha}}, not the latest',
                            { sha: review.commitOid.slice(0, 7) }
                          )}
                        >
                          {t(
                            'auto.components.PullRequestPage.reviewers.stateOutdated',
                            '{{state}} · outdated',
                            { state: review.stateLabel }
                          )}
                        </span>
                      ) : (
                        review.stateLabel
                      )
                    }
                  />
                  {review.isPending ? (
                    <RequestedMark
                      label={t(
                        'auto.components.PullRequestPage.reviewers.reRequested',
                        'Re-requested'
                      )}
                    />
                  ) : review.isAuthor ? (
                    <span
                      className="shrink-0 text-[11px] text-muted-foreground"
                      title={t(
                        'auto.components.PullRequestPage.reviewers.authorCannotReview',
                        "The author can't be asked to review their own pull request."
                      )}
                    >
                      {t('auto.components.PullRequestPage.reviewers.author', 'Author')}
                    </span>
                  ) : (
                    <RequestButton login={review.login} kind="re-request" controls={controls} />
                  )}
                </div>
                <RowError login={review.login} controls={controls} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {controls.unavailableReason ? (
        <ReviewerUnavailableNote
          reason={controls.unavailableReason}
          pullRequestUrl={controls.pullRequestUrl}
        />
      ) : null}
    </div>
  )
}
