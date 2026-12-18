// An item's linked PRs as its expanded row leads with them: one entry per PR however it was linked (a
// PR URL, a `pr:` ref or a linked worker's PR), from what the item's own host read. Review threads and
// comments are not read yet, so an open PR is never presented as clean.
import {
  botItemPrRefOfUrl,
  botItemPrUrl,
  parseBotItemPrRef,
  type BotItemLinkView,
  type BotItemPullRequest
} from './bot-items'

/** Past this a read is shown as stale: the host re-reads a linked PR no more often. */
export const BOT_ITEM_PR_STALE_MS = 300_000

type ShownPr = Extract<BotItemPullRequest, { shown: true }>

export type BotItemPrChecks = 'passing' | 'failing' | 'pending' | null
export type BotItemPrReview = 'approved' | 'changes_requested' | 'review_required' | null

export type BotItemPrEntry =
  | {
      kind: 'read'
      /** Lower-cased `owner/repo#n`: one PR however it was linked. */
      key: string
      repo: string
      number: number
      url: string
      title: string | null
      state: ShownPr['state']
      checks: BotItemPrChecks
      review: BotItemPrReview
      /** When the host's PR cache read it; null when only a workspace read is known. */
      checkedAt: number | null
      stale: boolean
      /** Reviews threads and comments: never read here, so an open PR never reads as clean. */
      feedback: 'not_checked' | null
    }
  /** `not_read`: linked, but no read of it on the item's host. `server`: server-hosted work. */
  | {
      kind: 'unavailable'
      key: string
      reason: 'not_read'
      /** `owner/repo#n` as linked. */
      label: string
      url: string | null
    }
  | { kind: 'unavailable'; key: 'server'; reason: 'server' }

export type BotItemPrSummary = {
  entries: BotItemPrEntry[]
  /** An open or draft PR, as last read. */
  open: Extract<BotItemPrEntry, { kind: 'read' }> | null
}

function checksOf(checks: string | null): BotItemPrChecks {
  return checks === 'success'
    ? 'passing'
    : checks === 'failure'
      ? 'failing'
      : checks === 'pending'
        ? 'pending'
        : null
}

function reviewOf(review: string | null): BotItemPrReview {
  return review === 'APPROVED'
    ? 'approved'
    : review === 'CHANGES_REQUESTED'
      ? 'changes_requested'
      : review === 'REVIEW_REQUIRED'
        ? 'review_required'
        : null
}

const isOpen = (entry: BotItemPrEntry): boolean =>
  entry.kind === 'read' && (entry.state === 'open' || entry.state === 'draft')

function rank(entry: BotItemPrEntry): number {
  if (isOpen(entry)) {
    return 0
  }
  return entry.kind === 'unavailable' ? (entry.reason === 'not_read' ? 1 : 3) : 2
}

export function botItemPrSummary(links: readonly BotItemLinkView[], now: number): BotItemPrSummary {
  const reads = new Map<string, { pr: ShownPr; at: number }>()
  const unread = new Map<string, { ref: string; at: number }>()
  let serverAt = -1
  const addRead = (pr: BotItemPullRequest, at: number): void => {
    if (!pr.shown) {
      serverAt = Math.max(serverAt, at)
      return
    }
    const key = (botItemPrRefOfUrl(pr.url) ?? pr.ref).toLowerCase()
    const known = reads.get(key)
    // The newest read of a PR linked more than once speaks for it; the newest link orders it.
    const newer = !known || (pr.checkedAt ?? -1) > (known.pr.checkedAt ?? -1)
    reads.set(key, { pr: newer ? pr : known.pr, at: Math.max(at, known?.at ?? -1) })
  }
  links.forEach((link, at) => {
    if (link.kind === 'dispatch' && link.pr) {
      addRead(link.pr, at)
    } else if (link.kind === 'pr') {
      if (link.pr) {
        addRead(link.pr, at)
      } else {
        const key = link.ref.trim().toLowerCase()
        unread.set(key, { ref: link.ref, at: Math.max(at, unread.get(key)?.at ?? -1) })
      }
    } else if (link.kind === 'url') {
      const ref = botItemPrRefOfUrl(link.ref)
      if (ref) {
        const key = ref.toLowerCase()
        unread.set(key, { ref, at: Math.max(at, unread.get(key)?.at ?? -1) })
      }
    }
  })
  const ordered: { entry: BotItemPrEntry; at: number }[] = []
  for (const [key, { pr, at }] of reads) {
    const open = pr.state === 'open' || pr.state === 'draft'
    ordered.push({
      at: Math.max(at, unread.get(key)?.at ?? -1),
      entry: {
        kind: 'read',
        key,
        repo:
          parseBotItemPrRef(botItemPrRefOfUrl(pr.url) ?? pr.ref)?.repo ??
          pr.ref.split('#')[0] ??
          pr.ref,
        number: pr.number,
        url: pr.url,
        title: pr.title || null,
        state: pr.state,
        checks: open ? checksOf(pr.checks) : null,
        review: open ? reviewOf(pr.review) : null,
        checkedAt: pr.checkedAt,
        // Merged and closed are final: only a PR that can still change goes stale.
        stale: open && (pr.checkedAt === null || now - pr.checkedAt > BOT_ITEM_PR_STALE_MS),
        feedback: open ? 'not_checked' : null
      }
    })
  }
  for (const [key, { ref, at }] of unread) {
    if (!reads.has(key)) {
      // A ref Orca can't parse still shows, as written, rather than reading as no PR.
      const label = parseBotItemPrRef(ref) ? ref.trim() : ref
      ordered.push({
        at,
        entry: { kind: 'unavailable', key, reason: 'not_read', label, url: botItemPrUrl(ref) }
      })
    }
  }
  if (serverAt >= 0) {
    ordered.push({ at: serverAt, entry: { kind: 'unavailable', key: 'server', reason: 'server' } })
  }
  const entries = ordered
    .sort((a, b) => rank(a.entry) - rank(b.entry) || b.at - a.at)
    .map(({ entry }) => entry)
  const open = entries.find(isOpen)
  return { entries, open: open?.kind === 'read' ? open : null }
}
