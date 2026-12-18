import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { expect, it } from 'vitest'
import {
  RPC_METHODS_WITHOUT_SHARED_PARAMS,
  RPC_PARAMS_BY_METHOD
} from '../../../../shared/rpc-contract/rpc-params-catalog.generated'
import { MOBILE_RPC_METHOD_ROUTES } from '../../../runtime/rpc/server/runtime-rpc-mobile-method-routing'
import teammateMethodClasses from '../../../runtime/rpc/callers/teammate-method-classes.json'

// Submitting or approving a review must stay a desktop user gesture: no agent-drivable surface may carry it.
const REVIEW_WRITE = /submit.*review|review.*submit|approve|pullrequestreview/i

it('no runtime RPC, mobile or teammate method can submit or approve a review', () => {
  const names = [
    ...Object.keys(RPC_PARAMS_BY_METHOD),
    ...RPC_METHODS_WITHOUT_SHARED_PARAMS,
    ...MOBILE_RPC_METHOD_ROUTES.keys(),
    ...JSON.stringify(teammateMethodClasses).match(/"[^"]+"/g)!
  ]
  expect(names.filter((name) => name.startsWith('github') && REVIEW_WRITE.test(name))).toEqual([])
})

const SRC = join(__dirname, '..', '..', '..', '..')
const ALLOWED = new Set(
  [
    'main/github/client/create/submit-pr-review.ts',
    'main/ipc/source-control/github-pr-review-handlers.ts',
    'main/ipc/source-control/lazy-github-secondary-handlers.ts',
    'main/backend/backend-integration-ipc-registration.ts',
    'shared/backend/backend-integration-ipc-channels.ts',
    'preload/api/github/gh-bridge-mutations-and-projects.ts',
    'preload/api/github/github-pull-request-api.ts'
  ].map((path) => path.split('/').join(sep))
)
const RENDERER_DIALOG = ['renderer', 'src', 'components', 'pull-request-page', 'review'].join(sep)

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : sourceFiles(path)
    }
    return /\.(ts|tsx|mjs)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

// Also covers the web and CLI clients, which can only reach what these files name.
it('only the desktop IPC path names the submit channel or posts a review', () => {
  const offenders = sourceFiles(SRC).filter((path) => {
    const file = relative(SRC, path)
    if (ALLOWED.has(file) || file.startsWith(RENDERER_DIALOG)) {
      return false
    }
    const text = readFileSync(path, 'utf8')
    return (
      /submitPRReview|prReviewSubmitContext/.test(text) ||
      /pulls\/[^'"`\n]*\/reviews['"`]/.test(text) ||
      /['"]pr['"],\s*['"]review['"]/.test(text) ||
      /addPullRequestReview|submitPullRequestReview|reviews\/[^'"`\n]*\/events/.test(text)
    )
  })
  expect(offenders).toEqual([])
})
