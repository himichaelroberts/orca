import { ghExecFileAsync } from '../../../git/command-runner/hosted-cli/gh-exec-file'
import { acquire, release } from '../../execution/github-operation-slots'
import { classifyPullRequestUpdateError } from '../../api/gh-error-classification'
import { extractExecError } from '../../../git/command-runner/process-capture/exec-error'
import type { LocalGitExecOptions } from '../../repositories/github-repository-identity'
import { resolveGitHubRepoExecution } from '../../repositories/github-api-repository'
import type { GitHubRepositoryIdentity as GitHubApiRepository } from '../../../../shared/github/repositories/repository-identity'
import type { GhExecOptions } from '../github-exec-scope'
import {
  codeHostFailure,
  classifiedFailure,
  type CodeHostFailure
} from '../../../../shared/source-control/code-host-failure-copy'
import {
  prReviewSubmitBlocker,
  prReviewSubmitBlockerText,
  type PRReviewEvent,
  type PRReviewSubmitContext,
  type PRReviewSubmitContextResult,
  type PRReviewSubmitResult
} from '../../../../shared/github/pull-requests/review-submit'

type RepoArgs = {
  repoPath: string
  prRepo?: GitHubApiRepository | null
  prNumber: number
  connectionId?: string | null
  localGitOptions?: LocalGitExecOptions
}

function ghFailure(err: unknown): CodeHostFailure {
  // Why: stderr only; execFile's message repeats the command line, review body included.
  const raw = extractExecError(err).stderr.trim()
  const stderr = raw.startsWith('Command failed') ? '' : raw
  // The classified copy is generic for 403/422; GitHub's own reason (e.g. own PR) is what the reviewer needs.
  return {
    ...classifiedFailure(classifyPullRequestUpdateError(stderr)),
    ...(stderr ? { errorDetail: stderr.replace(/^gh:\s*/, '') } : {})
  }
}

function parseObject(stdout: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(stdout)
  return typeof parsed === 'object' && parsed !== null
    ? Object.fromEntries(Object.entries(parsed))
    : {}
}

async function readContext(
  owner: string,
  repo: string,
  prNumber: number,
  ghOptions: GhExecOptions
): Promise<PRReviewSubmitContext | null> {
  // Same gh context as the POST, so the login shown is the login that submits.
  const [user, pr] = await Promise.all([
    ghExecFileAsync(['api', 'user', '--jq', '.login'], ghOptions),
    ghExecFileAsync(
      [
        'api',
        `repos/${owner}/${repo}/pulls/${String(prNumber)}`,
        '--jq',
        '{headSha: .head.sha, author: .user.login, state: .state, draft: .draft}'
      ],
      ghOptions
    )
  ])
  const login = user.stdout.trim()
  const data = parseObject(pr.stdout)
  if (!login || typeof data.headSha !== 'string' || !data.headSha) {
    return null
  }
  return {
    login,
    author: typeof data.author === 'string' && data.author ? data.author : null,
    headSha: data.headSha,
    state: data.state === 'open' ? 'open' : 'closed',
    // Fail closed: an unreadable flag withholds Approve, never grants it.
    draft: data.draft !== false
  }
}

/** Read-only: the dialog's login, author and current head, from the repo's own gh context. */
export async function getPRReviewSubmitContext(
  args: RepoArgs
): Promise<PRReviewSubmitContextResult> {
  const { ownerRepo, ghOptions } = await resolveGitHubRepoExecution(
    args.repoPath,
    args.prRepo,
    args.connectionId,
    args.localGitOptions
  )
  if (!ownerRepo) {
    return codeHostFailure('github.repoUnresolved')
  }
  await acquire()
  try {
    const context = await readContext(ownerRepo.owner, ownerRepo.repo, args.prNumber, ghOptions)
    return context ? { ok: true, ...context } : codeHostFailure('github.unexpectedResponse')
  } catch (err) {
    return ghFailure(err)
  } finally {
    release()
  }
}

/**
 * Submits one review pinned to `reviewedHeadSha`. Rereads the head first and refuses if it moved,
 * so a review never lands on commits the reviewer did not see; also refuses approving one's own PR.
 */
export async function submitPRReview(
  args: RepoArgs & { event: PRReviewEvent; body: string; reviewedHeadSha: string }
): Promise<PRReviewSubmitResult> {
  const { ownerRepo, ghOptions } = await resolveGitHubRepoExecution(
    args.repoPath,
    args.prRepo,
    args.connectionId,
    args.localGitOptions
  )
  if (!ownerRepo) {
    return codeHostFailure('github.repoUnresolved')
  }
  await acquire()
  try {
    let context: PRReviewSubmitContext | null
    try {
      context = await readContext(ownerRepo.owner, ownerRepo.repo, args.prNumber, ghOptions)
    } catch (err) {
      return ghFailure(err)
    }
    const blocker = prReviewSubmitBlocker({
      event: args.event,
      body: args.body,
      reviewedHeadSha: args.reviewedHeadSha,
      context
    })
    if (blocker) {
      return {
        ok: false,
        blocker,
        error: prReviewSubmitBlockerText(blocker),
        ...(blocker === 'head-moved' && context ? { currentHeadSha: context.headSha } : {})
      }
    }
    const { stdout } = await ghExecFileAsync(
      [
        'api',
        '-X',
        'POST',
        `repos/${ownerRepo.owner}/${ownerRepo.repo}/pulls/${String(args.prNumber)}/reviews`,
        '--raw-field',
        `commit_id=${args.reviewedHeadSha}`,
        // Why: without an event GitHub creates a pending review, which this slice never does.
        '--raw-field',
        `event=${args.event}`,
        '--raw-field',
        `body=${args.body}`
      ],
      { ...ghOptions, idempotent: false }
    )
    const data = parseObject(stdout)
    if (typeof data.id !== 'number' || !Number.isSafeInteger(data.id) || data.id < 1) {
      return codeHostFailure('github.unexpectedResponse')
    }
    return {
      ok: true,
      reviewId: data.id,
      commitId: typeof data.commit_id === 'string' ? data.commit_id : args.reviewedHeadSha,
      login: context?.login ?? ''
    }
  } catch (err) {
    return ghFailure(err)
  } finally {
    release()
  }
}
