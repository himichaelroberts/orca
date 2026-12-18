import type { GhAccountBinding } from '../../../shared/github/accounts/account-binding'
import { OptionalGhAccountExpectation } from '../../../shared/rpc-contract/github/github-repo-target-params'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { GitHubRepositoryIdentity as GitHubOwnerRepo } from '../../../shared/github/repositories/repository-identity'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'
import {
  addPRReviewComment,
  addPRReviewCommentReply
} from '../../github/client/create/add-pr-review-comment'
import { setPRFileViewed } from '../../github/client/update/pr-file-viewed'
import {
  getPRReviewSubmitContext,
  submitPRReview
} from '../../github/client/create/submit-pr-review'
import { isPRReviewEvent } from '../../../shared/github/pull-requests/review-submit'
import type { Store } from '../../persistence/loading-store/store'
import {
  assertRegisteredGitHubRepo,
  getGitHubLocalGitOptionArgs,
  getGitHubRepoConnectionId
} from './github-repo-routing'
import { broadcastGitHubWorkItemMutation } from '../../github/work-items/github-work-item-mutation-port'

export function registerGitHubPRReviewHandlers(store: Store, ipc: IpcHandleRegistrar): void {
  ipc.handle(
    'gh:setPRFileViewed',
    async (
      event,
      args: {
        repoPath: string
        repoId?: string
        prNumber: number
        prRepo?: GitHubOwnerRepo | null
        pullRequestId: string
        path: string
        viewed: boolean
        expectedGhAccount?: GhAccountBinding | null
      }
    ) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      if (
        typeof args.prNumber !== 'number' ||
        !Number.isInteger(args.prNumber) ||
        args.prNumber < 1
      ) {
        return false
      }
      if (!args.pullRequestId?.trim() || !args.path?.trim()) {
        return false
      }
      const expectedGhAccount = OptionalGhAccountExpectation.parse(args.expectedGhAccount)
      const ok = await setPRFileViewed({
        repoPath: repo.path,
        connectionId: getGitHubRepoConnectionId(repo),
        localGitOptions: getGitHubLocalGitOptionArgs(store, repo)[0],
        prRepo: args.prRepo ?? null,
        pullRequestId: args.pullRequestId.trim(),
        path: args.path,
        viewed: Boolean(args.viewed),
        ...(expectedGhAccount !== undefined ? { expectedGhAccount } : {})
      })
      if (ok) {
        broadcastGitHubWorkItemMutation(
          { repoPath: repo.path, repoId: repo.id, type: 'pr', number: args.prNumber },
          event.sender.id
        )
      }
      return ok
    }
  )

  ipc.handle(
    'gh:addPRReviewCommentReply',
    async (
      event,
      args: {
        repoPath: string
        repoId?: string
        sourceContext?: TaskSourceContext | null
        prNumber: number
        commentId: number
        body: string
        threadId?: string
        path?: string
        line?: number
        prRepo?: GitHubOwnerRepo | null
      }
    ) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      if (
        typeof args.prNumber !== 'number' ||
        !Number.isInteger(args.prNumber) ||
        args.prNumber < 1
      ) {
        return { ok: false, error: 'Invalid PR number' }
      }
      if (
        typeof args.commentId !== 'number' ||
        !Number.isInteger(args.commentId) ||
        args.commentId < 1
      ) {
        return { ok: false, error: 'Invalid comment ID' }
      }
      if (!args.body?.trim()) {
        return { ok: false, error: 'Comment body required' }
      }
      const result = await addPRReviewCommentReply(
        repo.path,
        args.prNumber,
        args.commentId,
        args.body.trim(),
        args.threadId,
        args.path,
        args.line,
        getGitHubRepoConnectionId(repo),
        args.prRepo ?? null,
        ...getGitHubLocalGitOptionArgs(store, repo)
      )
      if (result.ok) {
        broadcastGitHubWorkItemMutation(
          { repoPath: repo.path, repoId: repo.id, type: 'pr', number: args.prNumber },
          event.sender.id
        )
      }
      return result
    }
  )

  ipc.handle(
    'gh:addPRReviewComment',
    async (
      event,
      args: {
        repoPath: string
        prNumber: number
        prRepo?: GitHubOwnerRepo | null
        commitId: string
        path: string
        line: number
        startLine?: number
        body: string
      }
    ) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      if (
        typeof args.prNumber !== 'number' ||
        !Number.isInteger(args.prNumber) ||
        args.prNumber < 1
      ) {
        return { ok: false, error: 'Invalid PR number' }
      }
      if (typeof args.line !== 'number' || !Number.isInteger(args.line) || args.line < 1) {
        return { ok: false, error: 'Invalid line number' }
      }
      if (
        args.startLine !== undefined &&
        (typeof args.startLine !== 'number' ||
          !Number.isInteger(args.startLine) ||
          args.startLine < 1 ||
          args.startLine > args.line)
      ) {
        return { ok: false, error: 'Invalid start line' }
      }
      if (!args.commitId?.trim()) {
        return { ok: false, error: 'Missing PR head SHA' }
      }
      if (!args.path?.trim()) {
        return { ok: false, error: 'File path required' }
      }
      if (!args.body?.trim()) {
        return { ok: false, error: 'Comment body required' }
      }
      const result = await addPRReviewComment({
        repoPath: repo.path,
        prRepo: args.prRepo ?? null,
        prNumber: args.prNumber,
        commitId: args.commitId.trim(),
        path: args.path,
        line: args.line,
        startLine: args.startLine,
        body: args.body.trim(),
        connectionId: getGitHubRepoConnectionId(repo),
        localGitOptions: getGitHubLocalGitOptionArgs(store, repo)[0]
      })
      if (result.ok) {
        broadcastGitHubWorkItemMutation(
          { repoPath: repo.path, repoId: repo.id, type: 'pr', number: args.prNumber },
          event.sender.id
        )
      }
      return result
    }
  )

  // Desktop-renderer IPC only, by design: never add these to runtime RPC, CLI, mobile or web routes.
  ipc.handle(
    'gh:prReviewSubmitContext',
    async (
      _event,
      args: { repoPath: string; repoId?: string; prNumber: number; prRepo?: GitHubOwnerRepo | null }
    ) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      if (!isValidPRNumber(args.prNumber)) {
        return { ok: false, error: 'Invalid PR number' }
      }
      return getPRReviewSubmitContext({
        repoPath: repo.path,
        prRepo: args.prRepo ?? null,
        prNumber: args.prNumber,
        connectionId: getGitHubRepoConnectionId(repo),
        localGitOptions: getGitHubLocalGitOptionArgs(store, repo)[0]
      })
    }
  )

  ipc.handle(
    'gh:submitPRReview',
    async (
      event,
      args: {
        repoPath: string
        repoId?: string
        prNumber: number
        prRepo?: GitHubOwnerRepo | null
        event: unknown
        body: unknown
        reviewedHeadSha: unknown
      }
    ) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      if (!isValidPRNumber(args.prNumber)) {
        return { ok: false, error: 'Invalid PR number' }
      }
      if (!isPRReviewEvent(args.event)) {
        return { ok: false, error: 'Invalid review event' }
      }
      if (
        typeof args.reviewedHeadSha !== 'string' ||
        !/^[0-9a-f]{40}$/i.test(args.reviewedHeadSha)
      ) {
        return { ok: false, error: 'Missing PR head SHA' }
      }
      const result = await submitPRReview({
        repoPath: repo.path,
        prRepo: args.prRepo ?? null,
        prNumber: args.prNumber,
        event: args.event,
        body: typeof args.body === 'string' ? args.body.trim() : '',
        reviewedHeadSha: args.reviewedHeadSha,
        connectionId: getGitHubRepoConnectionId(repo),
        localGitOptions: getGitHubLocalGitOptionArgs(store, repo)[0]
      })
      if (result.ok) {
        broadcastGitHubWorkItemMutation(
          { repoPath: repo.path, repoId: repo.id, type: 'pr', number: args.prNumber },
          event.sender.id
        )
      }
      return result
    }
  )
}

function isValidPRNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}
