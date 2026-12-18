import { defineFixture } from '../../../component-fixtures/component-fixture'
import { SubmitReviewDialog } from './submit-dialog'
import type {
  PRReviewSubmitContextResult,
  PRReviewSubmitResult
} from '../../../../../shared/github/pull-requests/review-submit'

// Synthetic data only: invented repo, people and commits. Nothing here reaches GitHub.
const HEAD = 'c0ffee1234567890c0ffee1234567890c0ffee12'
const MOVED = 'ba5eba11ba5eba11ba5eba11ba5eba11ba5eba11'
const item = { number: 61, url: 'https://github.com/sample-org/sample-repo/pull/61' }

function stub(
  context: Partial<Extract<PRReviewSubmitContextResult, { ok: true }>>,
  submit = new Promise<PRReviewSubmitResult>(() => {})
): void {
  window.api.gh.prReviewSubmitContext = () =>
    Promise.resolve({
      ok: true,
      login: 'sample-reviewer',
      author: 'sample-author',
      headSha: HEAD,
      state: 'open',
      draft: false,
      ...context
    })
  window.api.gh.submitPRReview = () => submit
}

function Dialog({ requestedAccount = null }: { requestedAccount?: string | null }) {
  return (
    <div className="h-[560px] bg-background">
      <SubmitReviewDialog
        open
        onOpenChange={() => {}}
        item={item}
        reviewedHeadSha={HEAD}
        repoPath="/fixture/sample-repo"
        repoId="fixture-repo"
        prRepo={{ owner: 'sample-org', repo: 'sample-repo' }}
        onReload={() => {}}
        onSubmitted={() => {}}
        requestedAccount={requestedAccount}
      />
    </div>
  )
}

const settle = (ms = 80): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function typeBody(text: string): Promise<void> {
  const textarea = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')
  if (!textarea) {
    return
  }
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  setter?.call(textarea, text)
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}

async function choose(label: string): Promise<void> {
  const radio = document.querySelector<HTMLButtonElement>(
    `[role="dialog"] button[role="radio"][value="${label}"]`
  )
  radio?.click()
  await settle()
}

async function clickSubmit(): Promise<void> {
  const button = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (b) => b.textContent?.trim() === 'Submit review'
  )
  button?.click()
  await settle(120)
}

/** Opens on Comment, with the reviewed SHA and the submitting login. */
export const ready = defineFixture({
  width: 720,
  setup: () => stub({}),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await typeBody('Read through the eviction change; one question inline.')
  }
})

export const approve = defineFixture({
  width: 720,
  setup: () => stub({}),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await choose('APPROVE')
  }
})

/** Your own PR: only Comment is offered. */
export const ownPullRequest = defineFixture({
  width: 720,
  setup: () => stub({ author: 'Sample-Reviewer' }),
  render: () => <Dialog />,
  interact: () => settle()
})

/** A draft: Comment and Request changes are offered; Approve waits until it is marked ready. */
export const draftPullRequest = defineFixture({
  width: 720,
  setup: () => stub({ draft: true }),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await choose('REQUEST_CHANGES')
    await typeBody('Holding off until the migration lands.')
  }
})

/** GitHub's head moved since the diff loaded: submit is blocked until a reload. */
export const headMoved = defineFixture({
  width: 720,
  setup: () => stub({ headSha: MOVED }),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await typeBody('Looks right.')
  }
})

/** The inbox row belongs to another gh login than the one this repo submits as. */
export const accountMismatch = defineFixture({
  width: 720,
  setup: () => stub({}),
  render: () => <Dialog requestedAccount="sample-other-login" />,
  interact: async () => {
    await settle()
    await typeBody('Looks right.')
  }
})

export const submitting = defineFixture({
  width: 720,
  setup: () => stub({}),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await typeBody('Looks right.')
    await clickSubmit()
  }
})

/** GitHub refused: its reason stays in the dialog with the verdict and body. */
export const githubRefused = defineFixture({
  width: 720,
  setup: () =>
    stub(
      {},
      Promise.resolve({
        ok: false,
        error: 'Invalid update — gh: Review cannot be submitted (HTTP 422)',
        errorCode: 'invalidUpdate',
        errorDetail: 'Review cannot be submitted (HTTP 422)'
      })
    ),
  render: () => <Dialog />,
  interact: async () => {
    await settle()
    await choose('REQUEST_CHANGES')
    await typeBody('The cache key needs the tenant id.')
    await clickSubmit()
  }
})
