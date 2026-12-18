// E2E only: GitHub as a JSON file the test writes, read on every poll, so a journey never reaches github.com.
import { readFile } from 'node:fs/promises'
import type { ReviewRequestKey } from '../../../shared/github/review-inbox/review-inbox-types'
import {
  ReviewInboxSourceError,
  type AuthoredConfirmResult,
  type AuthoredPr,
  type ConfirmResult,
  type ReviewConfirmResult,
  type ReviewInboxPr,
  type ReviewInboxSource,
  type ReviewInboxTeam
} from './review-inbox-source'

export type ReviewInboxFixture = {
  /** Set to fail every poll, as gh would. */
  error?: 'gh-auth-missing' | 'rate-limited' | 'network' | 'search-error'
  user: string
  hits: ReviewRequestKey[]
  teams?: ReviewInboxTeam[]
  prs: Record<string, ReviewInboxPr | 'denied'>
  /** Open PRs the user authored; absent lists none. */
  authored?: ReviewRequestKey[]
  authoredPrs?: Record<string, AuthoredPr | 'denied'>
}

function confirmFrom<T>(
  prs: Record<string, T | 'denied'>,
  keys: readonly ReviewRequestKey[]
): Map<ReviewRequestKey, ConfirmResult<T>> {
  return new Map(
    keys.map((key): [ReviewRequestKey, ConfirmResult<T>] => {
      const pr = prs[key]
      return [
        key,
        pr === 'denied' ? { kind: 'denied' } : pr ? { kind: 'ok', pr } : { kind: 'error' }
      ]
    })
  )
}

export function createReviewInboxFixtureSource(path: string): ReviewInboxSource {
  const read = async (): Promise<ReviewInboxFixture> => {
    const parsed: ReviewInboxFixture = JSON.parse(await readFile(path, 'utf8'))
    return parsed
  }
  const failing = async (): Promise<ReviewInboxFixture> => {
    const fixture = await read()
    if (fixture.error) {
      throw new ReviewInboxSourceError(fixture.error, `fixture: ${fixture.error}`)
    }
    return fixture
  }
  return {
    accounts: async () => [{ user: (await failing()).user, scopes: ['repo', 'read:org'] }],
    search: async () => (await failing()).hits,
    myTeams: async () => (await read()).teams ?? [],
    confirm: async (_account, keys): Promise<Map<ReviewRequestKey, ReviewConfirmResult>> =>
      confirmFrom((await read()).prs, keys),
    searchAuthored: async () => (await failing()).authored ?? [],
    confirmAuthored: async (
      _account,
      keys
    ): Promise<Map<ReviewRequestKey, AuthoredConfirmResult>> =>
      confirmFrom((await read()).authoredPrs ?? {}, keys)
  }
}
