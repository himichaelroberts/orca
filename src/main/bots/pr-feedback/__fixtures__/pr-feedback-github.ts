// Synthesized REST payloads in GitHub's shapes (no real repo, account or id). A reply in a thread
// arrives as its own empty COMMENTED review plus the comment, as GitHub records it.
export const SUBJECT = 'acme/widgets#7'
export const HEAD = 'a'.repeat(40)
export const OLD_HEAD = 'b'.repeat(40)

const user = (login: string, type: 'User' | 'Bot' = 'User') => ({ login, id: 1000, type })

export const reviewPayload = (id: number, at: string, login = 'reviewer-a', commit = HEAD) => ({
  id,
  node_id: `PRR_${id}`,
  user: user(login, login.endsWith('[bot]') ? 'Bot' : 'User'),
  body: '',
  state: 'COMMENTED',
  commit_id: commit,
  submitted_at: at,
  html_url: `https://github.com/acme/widgets/pull/7#pullrequestreview-${id}`
})

export const inlinePayload = (
  id: number,
  reviewId: number,
  at: string,
  options: { login?: string; commit?: string; inReplyTo?: number; body?: string } = {}
) => ({
  id,
  node_id: `PRRC_${id}`,
  pull_request_review_id: reviewId,
  in_reply_to_id: options.inReplyTo ?? null,
  commit_id: options.commit ?? HEAD,
  original_commit_id: options.commit ?? HEAD,
  path: 'src/widget.ts',
  line: 12,
  user: user(options.login ?? 'reviewer-a', options.login?.endsWith('[bot]') ? 'Bot' : 'User'),
  body: options.body ?? 'rename this',
  created_at: at,
  html_url: `https://github.com/acme/widgets/pull/7#discussion_r${id}`
})

export const issueCommentPayload = (id: number, at: string, login = 'reviewer-a') => ({
  id,
  node_id: `IC_${id}`,
  user: user(login),
  body: 'issue-style comment',
  created_at: at,
  html_url: `https://github.com/acme/widgets/pull/7#issuecomment-${id}`
})

export const prPayload = (head = HEAD) => ({ head: { sha: head }, state: 'open', merged: false })

/** Review-bot posts in the shapes Cursor's GitHub App writes them, with synthesized text. */
export const BUGBOT = 'cursor[bot]'
const bugbotFooter = (commit: string) =>
  `\n\n<div><a href="https://cursor.com/open?link=${'x'.repeat(48)}">Fix in Cursor</a></div>\n\n<sup>Reviewed by [Cursor Bugbot](https://cursor.com/bugbot) for commit ${commit}.</sup>`

export const bugbotRunReview = (id: number, at: string, commit: string, found = 1) => ({
  ...reviewPayload(id, at, BUGBOT, commit),
  body: `<!-- BUGBOT_REVIEW -->\nCursor Bugbot has reviewed your changes and found ${found} potential issue.${bugbotFooter(commit)}`
})

export const bugbotFinding = (
  id: number,
  reviewId: number,
  at: string,
  commit: string,
  options: { title?: string; line?: number } = {}
) => ({
  ...inlinePayload(id, reviewId, at, { login: BUGBOT, commit }),
  line: options.line ?? 40,
  original_line: options.line ?? 40,
  body: `### ${options.title ?? 'Cache key ignores the tenant'}\n\n**Medium Severity**\n\n<!-- DESCRIPTION START -->\nTwo tenants with the same widget id read each other's cached rows.\n<!-- DESCRIPTION END -->\n<!-- BUGBOT_BUG_ID: ${id}-uuid -->${bugbotFooter(commit)}`
})

/** A Cursor automation's decision, posted as a COMMENTED review by the same login. */
export const automationVerdictReview = (
  id: number,
  at: string,
  commit: string,
  verdict: string
) => ({
  ...reviewPayload(id, at, BUGBOT, commit),
  body: `Example review automation decision: ${verdict}.\n\n<sub>Sent by an example review automation</sub>`
})

/** The GraphQL review read for one pull request: threads as `{ path, line, resolved, by[] }`. */
export const reviewGraphPayload = (
  threads: { path: string; line: number; resolved: boolean; by: string[]; firstId: number }[],
  decision = 'APPROVED',
  mergeState = 'CLEAN'
) => ({
  data: {
    repository: {
      pullRequest: {
        reviewDecision: decision,
        mergeStateStatus: mergeState,
        reviewThreads: {
          totalCount: threads.length,
          nodes: threads.map((thread) => ({
            isResolved: thread.resolved,
            isOutdated: false,
            path: thread.path,
            line: thread.line,
            originalLine: thread.line,
            comments: {
              totalCount: thread.by.length,
              nodes: thread.by.map((login, index) => ({
                databaseId: thread.firstId + index,
                author: { login },
                createdAt: `2026-11-03T00:2${index}:00Z`,
                url: `https://github.com/acme/widgets/pull/7#discussion_r${thread.firstId + index}`
              }))
            }
          }))
        }
      }
    }
  }
})
