import React from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  isPRReviewEvent,
  type PRReviewEvent
} from '../../../../../shared/github/pull-requests/review-submit'

/** Comment, Approve or Request changes; on your own PR only Comment, and on a draft never Approve. */
export function VerdictPicker({
  value,
  onChange,
  ownPullRequest,
  draft,
  idPrefix
}: {
  value: PRReviewEvent
  onChange: (value: PRReviewEvent) => void
  ownPullRequest: boolean
  /** Request changes stays: GitHub permits it on drafts. Approve waits for ready. */
  draft: boolean
  idPrefix: string
}): React.JSX.Element {
  const t = useTranslate()
  const verdicts: { value: PRReviewEvent; label: string; hint: string }[] = [
    {
      value: 'COMMENT',
      label: t('auto.components.PullRequestPage.submitReview.comment', 'Comment'),
      hint: t(
        'auto.components.PullRequestPage.submitReview.commentHint',
        'Feedback without approving or blocking.'
      )
    },
    {
      value: 'APPROVE',
      label: t('auto.components.PullRequestPage.submitReview.approve', 'Approve'),
      hint: t(
        'auto.components.PullRequestPage.submitReview.approveHint',
        'Approve these changes for merging.'
      )
    },
    {
      value: 'REQUEST_CHANGES',
      label: t('auto.components.PullRequestPage.submitReview.requestChanges', 'Request changes'),
      hint: t(
        'auto.components.PullRequestPage.submitReview.requestChangesHint',
        'Feedback that must be addressed before merging.'
      )
    }
  ]
  return (
    <RadioGroup
      layout="rows"
      value={value}
      onValueChange={(next) => {
        if (isPRReviewEvent(next)) {
          onChange(next)
        }
      }}
      aria-label={t('auto.components.PullRequestPage.submitReview.verdict', 'Review verdict')}
    >
      {verdicts.map((verdict) => {
        const disabled =
          (verdict.value !== 'COMMENT' && ownPullRequest) || (verdict.value === 'APPROVE' && draft)
        const id = `${idPrefix}-${verdict.value}`
        return (
          <label
            key={verdict.value}
            htmlFor={id}
            className={cn(
              'flex items-start gap-2.5 rounded-md px-2 py-1.5',
              disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-accent/60'
            )}
          >
            <RadioGroupItem id={id} value={verdict.value} disabled={disabled} className="mt-0.5" />
            <span className="flex min-w-0 flex-col">
              <span className="text-xs font-medium text-foreground">{verdict.label}</span>
              <span className="text-xs text-muted-foreground">{verdict.hint}</span>
            </span>
          </label>
        )
      })}
    </RadioGroup>
  )
}
