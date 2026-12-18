// The reconciler's reads through gh: the review and authored searches, the account's teams, and PR
// confirms in batches of 50.
// Read-only: every call here is a GraphQL query or a GET.
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { ghExecFileAsync } from '../../git/command-runner/hosted-cli/gh-exec-file'
import { extractExecError } from '../../git/command-runner/process-capture/exec-error'
import { parseAuthStatus } from '../accounts/auth-diagnose'
import {
  parseReviewRequestKey,
  reviewRequestKey,
  type ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'
import {
  ReviewInboxSourceError,
  type AuthoredPr,
  type ConfirmResult,
  type ReviewInboxPr,
  type ReviewInboxAccount,
  type ReviewInboxSource,
  type ReviewInboxTeam
} from './review-inbox-source'
import { mapReviewInboxPr, PR_FRAGMENT } from './review-inbox-gh-pr'
import {
  AUTHORED_PR_FRAGMENT,
  AUTHORED_PR_FRAGMENT_NAME,
  mapAuthoredPr
} from './review-inbox-gh-authored'

const HOST = 'github.com'
const SEARCH_QUERY = 'is:pr is:open review-requested:@me archived:false'
const AUTHORED_QUERY = 'is:pr is:open author:@me archived:false'
// 1,000 is GitHub search's own ceiling.
const MAX_SEARCH_PAGES = 10
const CONFIRM_BATCH = 50

const SEARCH = `query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { number repository { nameWithOwner } } }
  }
}`

const graphqlErrorSchema = lazyZodSchema(() =>
  z.object({
    type: z.string().optional(),
    path: z.array(z.union([z.string(), z.number()])).optional(),
    message: z.string().optional()
  })
)

function classify(error: unknown): ReviewInboxSourceError {
  const { stderr } = extractExecError(error)
  const message = `${error instanceof Error ? error.message : String(error)}\n${stderr}`
  if (/rate limit|secondary rate|abuse/i.test(message)) {
    return new ReviewInboxSourceError('rate-limited', message)
  }
  if (/HTTP 401|not logged in|authentication|gh auth login|bad credentials/i.test(message)) {
    return new ReviewInboxSourceError('gh-auth-missing', message)
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|network|timeout/i.test(message)) {
    return new ReviewInboxSourceError('network', message)
  }
  return new ReviewInboxSourceError('search-error', message)
}

/** gh exits 1 when a query returns any error, partial results included; keep the data it printed. */
async function graphql(
  account: ReviewInboxAccount,
  args: string[]
): Promise<{ data: Record<string, unknown> | null; errors: z.infer<typeof graphqlErrorSchema>[] }> {
  let stdout: string
  try {
    stdout = (
      await ghExecFileAsync(['api', 'graphql', ...args], {
        ghAccount: { host: HOST, user: account.user },
        idempotent: true
      })
    ).stdout
  } catch (error) {
    stdout = extractExecError(error).stdout
    if (!stdout.trim().startsWith('{')) {
      throw classify(error)
    }
  }
  const body = z
    .object({
      data: z.record(z.string(), z.unknown()).nullish(),
      errors: z.array(graphqlErrorSchema).optional()
    })
    .parse(JSON.parse(stdout))
  return { data: body.data ?? null, errors: body.errors ?? [] }
}

async function accounts(): Promise<ReviewInboxAccount[]> {
  let raw: string
  try {
    const { stdout, stderr } = await ghExecFileAsync(['auth', 'status'])
    raw = `${stdout}\n${stderr}`
  } catch (error) {
    const { stdout, stderr } = extractExecError(error)
    raw = `${stdout}\n${stderr}`
  }
  const found = parseAuthStatus(raw).filter((account) => account.host.toLowerCase() === HOST)
  if (found.length === 0) {
    throw new ReviewInboxSourceError('gh-auth-missing', 'gh is not logged in to github.com')
  }
  return found.map((account) => ({
    user: account.user,
    scopes: account.scopes.length > 0 ? account.scopes : null
  }))
}

async function searchKeys(account: ReviewInboxAccount, q: string): Promise<ReviewRequestKey[]> {
  const keys = new Set<ReviewRequestKey>()
  let after: string | null = null
  for (let page = 0; page < MAX_SEARCH_PAGES; page += 1) {
    const { data, errors } = await graphql(account, [
      '-f',
      `query=${SEARCH}`,
      '-f',
      `q=${q}`,
      ...(after ? ['-f', `after=${after}`] : [])
    ])
    const result = z
      .object({
        search: z.object({
          pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
          nodes: z.array(
            z
              .object({
                number: z.number().optional(),
                repository: z.object({ nameWithOwner: z.string() }).optional()
              })
              .nullable()
          )
        })
      })
      .safeParse(data)
    if (!result.success || errors.length > 0) {
      throw new ReviewInboxSourceError('search-error', errors[0]?.message ?? 'search failed')
    }
    for (const node of result.data.search.nodes) {
      const [owner, repo] = node?.repository?.nameWithOwner.split('/') ?? []
      if (owner && repo && node?.number) {
        keys.add(reviewRequestKey(owner, repo, node.number))
      }
    }
    const { hasNextPage, endCursor } = result.data.search.pageInfo
    if (!hasNextPage || !endCursor) {
      break
    }
    after = endCursor
  }
  return [...keys]
}

async function myTeams(account: ReviewInboxAccount): Promise<ReviewInboxTeam[] | null> {
  try {
    const { stdout } = await ghExecFileAsync(
      ['api', 'user/teams', '--paginate', '--jq', '.[] | [.organization.login, .slug] | @tsv'],
      { ghAccount: { host: HOST, user: account.user }, idempotent: true }
    )
    return stdout
      .split('\n')
      .map((line) => line.split('\t'))
      .filter(([org, slug]) => org && slug)
      .map(([org, slug]) => ({ org, slug }))
  } catch {
    // Without read:org GitHub answers 403; team rows then lean on the search hits.
    return null
  }
}

type ConfirmShape<T> = {
  fragmentName: string
  fragment: string
  map: (raw: unknown) => ConfirmResult<T>
  /** An error below the PR (a field the token can't read) fails the whole PR; else only the PR's own. */
  nestedErrorsFail: boolean
}

const REVIEW_SHAPE: ConfirmShape<ReviewInboxPr> = {
  fragmentName: 'ReviewInboxPr',
  fragment: PR_FRAGMENT,
  map: mapReviewInboxPr,
  nestedErrorsFail: true
}

const AUTHORED_SHAPE: ConfirmShape<AuthoredPr> = {
  fragmentName: AUTHORED_PR_FRAGMENT_NAME,
  fragment: AUTHORED_PR_FRAGMENT,
  map: mapAuthoredPr,
  nestedErrorsFail: false
}

async function confirmBatch<T>(
  account: ReviewInboxAccount,
  keys: readonly ReviewRequestKey[],
  results: Map<ReviewRequestKey, ConfirmResult<T>>,
  shape: ConfirmShape<T>
): Promise<void> {
  const variables: string[] = []
  const declarations: string[] = []
  const selections: string[] = []
  keys.forEach((key, index) => {
    const parsed = parseReviewRequestKey(key)
    if (!parsed) {
      return
    }
    declarations.push(`$o${index}: String!, $r${index}: String!, $n${index}: Int!`)
    selections.push(
      `p${index}: repository(owner: $o${index}, name: $r${index}) { pullRequest(number: $n${index}) { ...${shape.fragmentName} } }`
    )
    variables.push(
      '-f',
      `o${index}=${parsed.owner}`,
      '-f',
      `r${index}=${parsed.repo}`,
      '-F',
      `n${index}=${parsed.number}`
    )
  })
  if (selections.length === 0) {
    return
  }
  const query = `query(${declarations.join(', ')}) {\n${selections.join('\n')}\n}\n${shape.fragment}`
  let response: Awaited<ReturnType<typeof graphql>>
  try {
    response = await graphql(account, ['-f', `query=${query}`, ...variables])
  } catch {
    keys.forEach((key) => results.set(key, { kind: 'error' }))
    return
  }
  keys.forEach((key, index) => {
    const alias = `p${index}`
    // path is [alias] or [alias, 'pullRequest'] for the PR itself; anything deeper is one of its fields.
    const error = response.errors.find(
      (entry) =>
        entry.path?.[0] === alias && (shape.nestedErrorsFail || (entry.path?.length ?? 0) <= 2)
    )
    const repository = response.data?.[alias]
    const pullRequest =
      typeof repository === 'object' && repository !== null && 'pullRequest' in repository
        ? repository.pullRequest
        : null
    if (error) {
      results.set(
        key,
        error.type === 'NOT_FOUND' || error.type === 'FORBIDDEN'
          ? { kind: 'denied' }
          : { kind: 'error' }
      )
    } else if (pullRequest === null) {
      results.set(key, { kind: 'denied' })
    } else {
      results.set(key, shape.map(pullRequest))
    }
  })
}

async function confirmWith<T>(
  account: ReviewInboxAccount,
  keys: readonly ReviewRequestKey[],
  shape: ConfirmShape<T>
): Promise<Map<ReviewRequestKey, ConfirmResult<T>>> {
  const results = new Map<ReviewRequestKey, ConfirmResult<T>>()
  for (let start = 0; start < keys.length; start += CONFIRM_BATCH) {
    await confirmBatch(account, keys.slice(start, start + CONFIRM_BATCH), results, shape)
  }
  return results
}

export const ghReviewInboxSource: ReviewInboxSource = {
  accounts,
  search: (account) => searchKeys(account, SEARCH_QUERY),
  myTeams,
  confirm: (account, keys) => confirmWith(account, keys, REVIEW_SHAPE),
  searchAuthored: (account) => searchKeys(account, AUTHORED_QUERY),
  confirmAuthored: (account, keys) => confirmWith(account, keys, AUTHORED_SHAPE)
}
