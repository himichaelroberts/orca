// A linked worker's runs as orchestration still records them: each step of the follow-up chain its
// link names, from when it was dispatched to when it settled. Read while the Run is held (its item
// open), and kept on the item so its stats outlive the Run's cleanup.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { getFollowUpDispatch } from '../runtime/orchestration/db/dispatch-context/worker-follow-up-lineage'
import type { BotItemWorkerRunRecord } from './bot-item-timeline-tables'

const MAX_CHAIN_STEPS = 100

function epochMs(timestamp: string | null | undefined): number | null {
  const parsed = timestamp ? Date.parse(exposeUtcTimestamp(timestamp) ?? timestamp) : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}

/** The runs of the chain that starts at `ref`, in order; empty once orchestration has none of it. */
export function readBotItemChainRuns(
  db: OrchestrationDb,
  itemUid: string,
  ref: string
): BotItemWorkerRunRecord[] {
  const runs: BotItemWorkerRunRecord[] = []
  let row = db.getDispatchContextById(ref)
  const seen = new Set<string>()
  while (row && !seen.has(row.id) && seen.size < MAX_CHAIN_STEPS) {
    seen.add(row.id)
    const startedAt = epochMs(row.dispatched_at ?? row.created_at)
    if (startedAt !== null) {
      const settled = row.status !== 'pending' && row.status !== 'dispatched'
      const settledAt = settled
        ? (epochMs(row.completed_at) ?? epochMs(row.last_heartbeat_at) ?? startedAt)
        : null
      runs.push({ itemUid, ref, dispatchId: row.id, startedAt, settledAt })
    }
    row = getFollowUpDispatch(db, row.id)
  }
  return runs
}
