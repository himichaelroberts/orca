import React, { useId, useRef, useState } from 'react'
import { AlertTriangle, ExternalLink, GitCommitHorizontal, Loader2, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { codeHostErrorText } from '@/lib/source-control/remote/code-host-error-copy'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { inboxAccountFor, useReviewSubmitContext } from './use-submit-context'
import { VerdictPicker } from './verdict-picker'
import type { GitHubRepositoryIdentity as GitHubOwnerRepo } from '../../../../../shared/github/repositories/repository-identity'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'
import {
  isOwnPullRequest,
  prReviewSubmitBlocker,
  type PRReviewEvent,
  type PRReviewSubmitBlocker,
  type PRReviewSubmitResult
} from '../../../../../shared/github/pull-requests/review-submit'

export type SubmitReviewDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: Pick<GitHubWorkItem, 'number' | 'url'>
  /** The head the Files tab rendered; shown, and sent as `commit_id`. */
  reviewedHeadSha: string | undefined
  repoPath: string
  repoId: string | null
  prRepo: GitHubOwnerRepo | null
  /** Rereads the PR so the diff, and this dialog, move to the new head. */
  onReload: () => void
  onSubmitted: () => void
  /** The inbox row's login; looked up from the inbox when omitted. */
  requestedAccount?: string | null
}

const shortSha = (sha: string): string => sha.slice(0, 7)

type SubmitBridge = NonNullable<typeof window.api.gh.submitPRReview>

/** One POST per click; a thrown bridge error becomes a plain failure, never a retry. */
async function sendReview(
  send: SubmitBridge,
  args: Parameters<SubmitBridge>[0]
): Promise<PRReviewSubmitResult> {
  try {
    return await send(args)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function SubmitReviewDialog(props: SubmitReviewDialogProps): React.JSX.Element {
  const { open, onOpenChange, item, reviewedHeadSha, repoPath, repoId, prRepo } = props
  const t = useTranslate()
  const bodyId = useId()
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  // Why: state lags a double click; the ref keeps one click to one POST.
  const inFlightRef = useRef(false)
  const [event, setEvent] = useState<PRReviewEvent>('COMMENT')
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [wasOpen, setWasOpen] = useState(false)
  const [errorSha, setErrorSha] = useState(reviewedHeadSha)

  // Why: the default verdict is always Comment; a reopened dialog never remembers an Approve.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setEvent('COMMENT')
      setSubmitError(null)
      setSubmitting(false)
    }
  }
  // Why: a reload that moves the diff to a new head clears the last attempt's error.
  if (errorSha !== reviewedHeadSha) {
    setErrorSha(reviewedHeadSha)
    setSubmitError(null)
  }

  const [contextState, setContextState] = useReviewSubmitContext({
    open,
    repoPath,
    repoId,
    prNumber: item.number,
    prRepo,
    reviewedHeadSha
  })

  const context = contextState.status === 'ready' ? contextState.context : null
  const ownPullRequest = isOwnPullRequest(context)
  const draft = context?.draft ?? false
  // Why: a verdict picked before GitHub answered falls back to Comment once it is not offered.
  if ((event !== 'COMMENT' && ownPullRequest) || (event === 'APPROVE' && draft)) {
    setEvent('COMMENT')
  }
  const blocker: PRReviewSubmitBlocker | null = context
    ? prReviewSubmitBlocker({ event, body, reviewedHeadSha, context })
    : null
  const inboxAccount =
    props.requestedAccount !== undefined
      ? props.requestedAccount
      : inboxAccountFor(item.url, item.number)
  const accountMismatch =
    !!context && !!inboxAccount && inboxAccount.toLowerCase() !== context.login.toLowerCase()
  const canSubmit = !!context && !!reviewedHeadSha && blocker === null && !submitting

  const blockerText: Record<PRReviewSubmitBlocker, string> = {
    'body-required': t(
      'auto.components.PullRequestPage.submitReview.bodyRequired',
      'Write a review body to comment or request changes.'
    ),
    'own-pull-request': t(
      'auto.components.PullRequestPage.submitReview.ownPullRequest',
      'You cannot approve or request changes on your own pull request.'
    ),
    'head-moved': t(
      'auto.components.PullRequestPage.submitReview.headMoved',
      'New commits since you loaded this diff. Reload to review the latest commits.'
    ),
    'head-unknown': t(
      'auto.components.PullRequestPage.submitReview.headUnknown',
      'Could not confirm the pull request head. Reload and try again.'
    ),
    'pull-request-closed': t(
      'auto.components.PullRequestPage.submitReview.closed',
      'This pull request is closed.'
    ),
    'draft-approval': t(
      'auto.components.PullRequestPage.submitReview.draftApproval',
      'Approval waits until the pull request is marked ready for review.'
    )
  }

  const submit = async (): Promise<void> => {
    const send = window.api.gh.submitPRReview
    if (!canSubmit || !send || !reviewedHeadSha || inFlightRef.current) {
      return
    }
    inFlightRef.current = true
    setSubmitting(true)
    setSubmitError(null)
    const result = await sendReview(send, {
      repoPath,
      repoId,
      prNumber: item.number,
      prRepo,
      event,
      body: body.trim(),
      reviewedHeadSha
    })
    inFlightRef.current = false
    setSubmitting(false)
    if (result.ok) {
      toast.success(
        t(
          'auto.components.PullRequestPage.submitReview.submitted',
          'Review submitted on {{sha}}.',
          { sha: shortSha(result.commitId) }
        )
      )
      setBody('')
      onOpenChange(false)
      props.onSubmitted()
      return
    }
    if ('blocker' in result) {
      if (result.currentHeadSha && context) {
        setContextState({
          status: 'ready',
          context: { ...context, headSha: result.currentHeadSha }
        })
      }
      setSubmitError(blockerText[result.blocker])
      return
    }
    const detail = 'errorDetail' in result ? result.errorDetail?.trim() : undefined
    const copy = codeHostErrorText(result) || result.error
    setSubmitError(detail && !copy.includes(detail) ? `${copy} GitHub: ${detail}` : copy)
  }

  const shownProblem =
    submitError ??
    (blocker &&
    blocker !== 'body-required' &&
    blocker !== 'own-pull-request' &&
    blocker !== 'draft-approval'
      ? blockerText[blocker]
      : null)

  return (
    <Dialog open={open} onOpenChange={(next) => (submitting ? undefined : onOpenChange(next))}>
      <DialogContent
        surface="security"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          bodyRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t('auto.components.PullRequestPage.submitReview.title', 'Submit review')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'auto.components.PullRequestPage.submitReview.description',
              'Posts to GitHub as soon as you submit. Line comments you already added stay as they are.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex min-w-0 flex-col gap-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs"
          data-testid="submit-review-revision"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <GitCommitHorizontal className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground">
              {t('auto.components.PullRequestPage.submitReview.reviewing', 'Reviewing')}
            </span>
            <span className="font-mono text-foreground" title={reviewedHeadSha}>
              {reviewedHeadSha ? shortSha(reviewedHeadSha) : '—'}
            </span>
            <span className="text-muted-foreground/60">·</span>
            <span className="text-muted-foreground">
              {t('auto.components.PullRequestPage.submitReview.as', 'as')}
            </span>
            {contextState.status === 'loading' ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {t('auto.components.PullRequestPage.submitReview.checking', 'Checking GitHub…')}
              </span>
            ) : context ? (
              <span className="truncate font-medium text-foreground">@{context.login}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </div>
          {context && blocker === 'head-moved' ? (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <span>
                {t('auto.components.PullRequestPage.submitReview.headNow', 'GitHub head is now')}
              </span>
              <span className="font-mono text-foreground">{shortSha(context.headSha)}</span>
            </div>
          ) : null}
          {accountMismatch && context ? (
            <div className="flex items-start gap-1.5 text-muted-foreground">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              <span>
                {t(
                  'auto.components.PullRequestPage.submitReview.accountMismatch',
                  'The review request is for @{{requested}}, but this repository submits as @{{login}}.',
                  { requested: inboxAccount, login: context.login }
                )}
              </span>
            </div>
          ) : null}
        </div>

        <VerdictPicker
          value={event}
          onChange={setEvent}
          ownPullRequest={ownPullRequest}
          draft={draft}
          idPrefix={bodyId}
        />
        {ownPullRequest || draft ? (
          <p className="-mt-2 px-2 text-xs text-muted-foreground">
            {blockerText[ownPullRequest ? 'own-pull-request' : 'draft-approval']}
          </p>
        ) : null}

        <div className="space-y-1">
          <Label htmlFor={bodyId} variant="dialog-muted">
            {t('auto.components.PullRequestPage.submitReview.body', 'Review summary')}
          </Label>
          <Textarea
            id={bodyId}
            ref={bodyRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={5}
            placeholder={
              event === 'APPROVE'
                ? t(
                    'auto.components.PullRequestPage.submitReview.bodyOptional',
                    'Optional for an approval'
                  )
                : t(
                    'auto.components.PullRequestPage.submitReview.bodyPlaceholder',
                    'Leave a summary'
                  )
            }
          />
        </div>

        {contextState.status === 'error' || contextState.status === 'unavailable' ? (
          <p role="alert" className="text-xs text-destructive">
            {contextState.status === 'error'
              ? contextState.message
              : t(
                  'auto.components.PullRequestPage.submitReview.unavailable',
                  'Submitting reviews is only available in the desktop app.'
                )}
          </p>
        ) : shownProblem ? (
          <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{shownProblem}</span>
          </p>
        ) : null}

        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="link-muted"
            size="sm"
            onClick={(e) =>
              openAppHttpLink(`${item.url.replace(/\/$/, '')}/files`, {
                event: e,
                destination: 'system'
              })
            }
          >
            <ExternalLink className="size-3.5" />
            {t('auto.components.PullRequestPage.reviewOnGitHub', 'Review on GitHub')}
          </Button>
          <div className="flex gap-2">
            {blocker === 'head-moved' || blocker === 'head-unknown' ? (
              <Button type="button" variant="outline" size="sm" onClick={props.onReload}>
                <RotateCw className="size-3.5" />
                {t('auto.components.PullRequestPage.submitReview.reload', 'Reload diff')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                {t('auto.components.PullRequestPage.submitReview.cancel', 'Cancel')}
              </Button>
            )}
            <Button type="button" size="sm" disabled={!canSubmit} onClick={() => void submit()}>
              {submitting ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {t('auto.components.PullRequestPage.submitReview.submit', 'Submit review')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
