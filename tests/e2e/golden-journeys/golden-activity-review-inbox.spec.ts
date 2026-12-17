import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

// GitHub as a file the app reads on every poll: the journey never reaches github.com or gh.
const FIXTURE = path.join(mkdtempSync(path.join(tmpdir(), 'orca-review-inbox-')), 'github.json')
const KEY = 'example/workbench#7'
const REQUESTED_AT = Date.parse('2026-01-05T10:00:00Z')

function pr(requested: boolean): object {
  return {
    title: 'Retry webhook deliveries with backoff',
    url: 'https://github.com/example/workbench/pull/7',
    state: 'OPEN',
    isDraft: false,
    requestedUsers: requested ? ['reviewer'] : [],
    requestedTeams: [],
    latestReviews: [],
    timeline: [
      {
        kind: 'requested',
        at: REQUESTED_AT,
        actor: { login: 'dana-lee', isBot: false },
        reviewer: { kind: 'user', login: 'reviewer' }
      },
      ...(requested
        ? []
        : [
            {
              kind: 'removed',
              at: REQUESTED_AT + 60_000,
              actor: { login: 'dana-lee', isBot: false },
              reviewer: { kind: 'user', login: 'reviewer' }
            }
          ])
    ]
  }
}

function writeGitHub(state: 'requested' | 'removed' | 'logged-out'): void {
  const fixture =
    state === 'requested'
      ? { user: 'reviewer', hits: [KEY], prs: { [KEY]: pr(true) } }
      : state === 'removed'
        ? { user: 'reviewer', hits: [], prs: { [KEY]: pr(false) } }
        : { error: 'gh-auth-missing', user: 'reviewer', hits: [], prs: {} }
  writeFileSync(FIXTURE, JSON.stringify(fixture))
}

test.use({ orcaAppExtraEnv: { ORCA_E2E_REVIEW_INBOX_FIXTURE: FIXTURE } })

test('@golden a review request lights Activity, opens its PR in Orca, and leaves only when GitHub drops it', async ({
  orcaPage
}) => {
  // The app first reads this once the Activity rail mounts, so a rerun starts from a fresh request.
  writeGitHub('requested')
  await orcaPage.setViewportSize({ width: 1280, height: 800 })
  await waitForSessionReady(orcaPage)
  await orcaPage.evaluate(async () => {
    const store = window.__store!
    store.setState({
      repos: store.getState().repos.map((repo) => ({
        ...repo,
        displayName: 'example/workbench',
        upstream: { owner: 'example', repo: 'workbench' }
      }))
    })
    await store
      .getState()
      .updateSettings({ experimentalAppRail: true, experimentalActivityCenter: true })
  })

  // A1: a direct request lights the rail and lists a New card.
  const rail = orcaPage.locator('[data-app-rail-item="activity"]')
  await expect(rail).toHaveAccessibleDescription('New activity', { timeout: 20_000 })
  await rail.click()
  await orcaPage.locator('[data-review-chip]').click()
  const card = orcaPage.locator(`[data-review-card="${KEY}"]`)
  await expect(card).toHaveAttribute('data-review-state', 'new')
  await expect(card).toContainText('Requested by dana-lee')

  // A4: Open in Orca opens the PR page and reads the card; the rail goes quiet.
  await card.getByRole('button', { name: 'Open in Orca' }).click()
  await expect
    .poll(() =>
      orcaPage.evaluate(() => window.__store!.getState().taskPageData?.openGitHubWorkItem?.number)
    )
    .toBe(7)
  await expect(rail).toHaveAccessibleDescription('')
  await rail.click()
  await expect(card).toHaveAttribute('data-review-state', 'seen')

  // A9: GitHub drops the request; the card resolves and only GitHub could have done it.
  writeGitHub('removed')
  const checkNow = orcaPage.getByRole('button', { name: 'Check GitHub now' })
  await checkNow.click()
  await expect(card).toHaveAttribute('data-review-state', 'resolved')
  await expect(card).toContainText('Request removed')
  await expect(rail).toHaveAccessibleDescription('')

  // A13: gh logs out; the list stays, under a banner that says coverage is paused.
  writeGitHub('logged-out')
  await checkNow.click()
  await expect(orcaPage.locator('[data-review-coverage="gh-auth-missing"]')).toContainText(
    'Review coverage paused'
  )
  await expect(card).toBeVisible()
  await expect(orcaPage.locator('[data-review-empty]')).toHaveCount(0)
})
