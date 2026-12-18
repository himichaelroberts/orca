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
