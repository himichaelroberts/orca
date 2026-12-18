import { useEffect, useState } from 'react'
import { codeHostErrorText } from '@/lib/source-control/remote/code-host-error-copy'
import { readReviewInboxSnapshot } from '@/lib/review-inbox/review-inbox-client'
import type { GitHubRepositoryIdentity as GitHubOwnerRepo } from '../../../../../shared/github/repositories/repository-identity'
import { parseGitHubItemRepository } from '../../../../../shared/github/work-items/work-item-target'
import type { PRReviewSubmitContext } from '../../../../../shared/github/pull-requests/review-submit'

export type ReviewSubmitContextState =
  | { status: 'loading' }
  | { status: 'ready'; context: PRReviewSubmitContext }
  | { status: 'error'; message: string }
  | { status: 'unavailable' }

/** Web and mobile clients have no submit bridge: there, Review opens GitHub. */
export function desktopCanSubmitReview(): boolean {
  return typeof window.api.gh.submitPRReview === 'function'
}

/** The inbox row's gh login for this PR, if the inbox holds one. */
export function inboxAccountFor(url: string, number: number): string | null {
  const repo = parseGitHubItemRepository(url)
  if (!repo) {
    return null
  }
  const key = `${repo.owner}/${repo.repo}#${String(number)}`.toLowerCase()
  const row = readReviewInboxSnapshot().rows.find((r) => r.key.toLowerCase() === key)
  return row?.account ?? null
}

/** Reads the submitting login and GitHub's current head each time the dialog opens or the diff moves. */
export function useReviewSubmitContext(args: {
  open: boolean
  repoPath: string
  repoId: string | null
  prNumber: number
  prRepo: GitHubOwnerRepo | null
  reviewedHeadSha: string | undefined
}): [ReviewSubmitContextState, (next: ReviewSubmitContextState) => void] {
  const { open, repoPath, repoId, prNumber, prRepo, reviewedHeadSha } = args
  const [state, setState] = useState<ReviewSubmitContextState>({ status: 'loading' })
  // Primitives, so a fresh prRepo object each render does not refetch.
  const prOwner = prRepo?.owner
  const prName = prRepo?.repo
  const prHost = prRepo?.host
  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    setState({ status: 'loading' })
    const read = window.api.gh.prReviewSubmitContext
    if (!read) {
      setState({ status: 'unavailable' })
      return
    }
    const target =
      prOwner && prName
        ? { owner: prOwner, repo: prName, ...(prHost ? { host: prHost } : {}) }
        : null
    void read({ repoPath, repoId, prNumber, prRepo: target })
      .then((result) => {
        if (cancelled) {
          return
        }
        if (result.ok) {
          setState({
            status: 'ready',
            context: {
              login: result.login,
              author: result.author,
              headSha: result.headSha,
              state: result.state,
              draft: result.draft
            }
          })
        } else {
          setState({ status: 'error', message: codeHostErrorText(result) || result.error })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error)
          })
        }
      })
    return () => {
      cancelled = true
    }
    // Why: reviewedHeadSha is a trigger only: a reload that moves the head reruns the check.
  }, [open, repoPath, repoId, prNumber, prOwner, prName, prHost, reviewedHeadSha])
  return [state, setState]
}
