// Bot items on this host (bot-items.sqlite, next to bot-work.sqlite): one row of current state per
// item and an append-only event log, each write one transaction with any mail it owes. The status machine and who may write which field are enforced inside those transactions.
import SyncDatabase from '../sqlite/sync-database'
import { AGENT_SESSION_ATTACHMENTS_DIR_NAME } from '../../shared/agent-session/agent-session-attachments'
import { hardenSqliteDatabaseFiles } from '../sqlite/harden-database-files'
import { BotItemError } from './bot-item-error'
import { ensureKeptWaitingAsks, hasKeptWaitingAsks } from './bot-item-waiting-ask-keep'
import { migrateBotItems } from './bot-items-schema'
import { BotItemsOwner } from './bot-items-owner'
import {
  BotPrWatchTables,
  type BotPrWatchArmInput,
  type BotPrWatchSyncScope
} from './bot-pr-watch-tables'
import type { BotPrWatchPatch } from './bot-pr-watch-triggers'
import { PrFeedbackTables, type PrFeedbackObjectInput } from './pr-feedback/pr-feedback-tables'
import { PrFeedbackBotPosts } from './pr-feedback/pr-feedback-bot-posts'
import { PrFeedbackIntents } from './pr-feedback/pr-feedback-intents'
import { ownerCommentAttachmentBody } from './bot-item-comment-attachment-body'
import { agentSessionAttachmentReferences } from '../native-chat/agent-session-attachments/agent-session-attachment-references'
import { eventRecordOf } from './bot-items-rows'
import { BotItemNeedsYouCounts } from './bot-item-needs-you-counts'
import type { BotItemListQuery } from './bot-items-reads'
import {
  importBotItemsTransplant,
  type BotItemsTransplantResult,
  type BotItemsTransplantRows
} from './transplant/bot-items-transplant'
import {
  ensureBotItemTimelineTables,
  closeLostBotItemTurn,
  endBotItemTurns,
  hasBotItemTurnsToEnd,
  insertHostOfflineGap,
  upsertBotItemTurn,
  type BotItemBotTurnRecord,
  readBotItemTimelineRows,
  upsertBotItemWorkerRuns,
  type BotItemTimelineRows,
  type BotItemWorkerRunRecord
} from './bot-item-timeline-tables'
import {
  readBotItemChatNames,
  upsertBotItemChatNames,
  type BotItemChatNameRecord
} from './bot-item-chat-names'

export { BotItemError }

const OWED_ATTACHMENT_COMMENTS = `mail = 'owed' AND kind = 'commented'
  AND json_extract(actor, '$.kind') = 'owner'
  AND (json_array_length(data, '$.images') > 0
    OR instr(lower(json_extract(data, '$.text')), '${AGENT_SESSION_ATTACHMENTS_DIR_NAME}') > 0)`

export class BotItemsStore extends BotItemsOwner {
  private readonly needsYouCounts = new BotItemNeedsYouCounts(this.db)
  private readonly prWatches = new BotPrWatchTables(this.db, this.readOnly, (write) =>
    this.transaction(write)
  )
  private readonly prFeedback = new PrFeedbackTables(this.db, this.readOnly, (write) =>
    this.transaction(write)
  )
  private readonly prIntents = new PrFeedbackIntents(this.db, this.readOnly, (write) =>
    this.transaction(write)
  )
  private readonly prBotPosts = new PrFeedbackBotPosts(this.db, this.readOnly, (write) =>
    this.transaction(write)
  )

  /** The file lives in the profile folder, which exists before any runtime reads it. */
  static open(path: string): BotItemsStore {
    const db = new SyncDatabase(path)
    db.pragma('journal_mode = WAL')
    db.pragma('busy_timeout = 5000')
    const access = migrateBotItems(db)
    if (access === 'current') {
      ensureKeptWaitingAsks(db)
      db.exec(`CREATE INDEX IF NOT EXISTS idx_item_events_comment_request
        ON item_events(item_uid, json_extract(data, '$.requestId'))
        WHERE kind = 'commented' AND json_extract(data, '$.requestId') IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_item_events_owed_attachment_comments
        ON item_events(id) WHERE ${OWED_ATTACHMENT_COMMENTS};
        CREATE INDEX IF NOT EXISTS idx_item_events_status_at
        ON item_events(item_uid, created_at) WHERE kind = 'status';
        CREATE INDEX IF NOT EXISTS idx_items_owner_chat
        ON items(owner_bot_id, chat_id)`)
      ensureBotItemTimelineTables(db)
      PrFeedbackTables.ensure(db)
      PrFeedbackIntents.ensure(db)
      PrFeedbackBotPosts.ensure(db)
    }
    if (path !== ':memory:') {
      hardenSqliteDatabaseFiles(path)
    }
    return new BotItemsStore(db, access === 'read-only', access === 'current')
  }

  /** Visible Needs you counts and newest non-owner events, plus the next time to refresh. */
  needsYou(
    botIds: readonly string[],
    now: number,
    legacyDays?: Readonly<Record<string, number | null>>,
    people: Pick<BotItemListQuery, 'actsForAccounts'> = { actsForAccounts: null }
  ) {
    return this.needsYouCounts.read(botIds, now, legacyDays, people)
  }

  /** Accepted uploads stay with the outbox until mail has custody, even when the first chat is deleted. */
  owedCommentAttachmentUploads(root: string): string[] {
    const uploads = new Set<string>()
    const rows = this.db
      .prepare(`SELECT * FROM item_events WHERE ${OWED_ATTACHMENT_COMMENTS} ORDER BY id`)
      .iterate()
    for (const row of rows) {
      const body = ownerCommentAttachmentBody(eventRecordOf(row))
      if (body) {
        for (const id of agentSessionAttachmentReferences(root, body)) {
          uploads.add(id)
        }
      }
    }
    return [...uploads]
  }

  /** The item's status moves, ETAs, recorded worker runs and this host's sleeps; null when it is gone. */
  timeline(uid: string): (BotItemTimelineRows & { createdAt: number }) | null {
    const item = this.get(uid)
    return item
      ? { createdAt: item.createdAt, ...readBotItemTimelineRows(this.db, uid, item.createdAt) }
      : null
  }

  /** Linked workers' runs as orchestration read them; a newer build's file keeps its own. */
  recordWorkerRuns(runs: readonly BotItemWorkerRunRecord[]): void {
    if (!this.readOnly && runs.length > 0) {
      this.transaction(() => upsertBotItemWorkerRuns(this.db, runs))
    }
  }

  /** Names of chats that ran for items, kept for when a chat is deleted. */
  recordChatNames(names: readonly BotItemChatNameRecord[]): void {
    if (!this.readOnly && names.length > 0) {
      this.transaction(() => upsertBotItemChatNames(this.db, names))
    }
  }

  chatNames(chatIds: readonly string[]): BotItemChatNameRecord[] {
    return readBotItemChatNames(this.db, chatIds)
  }

  /** A bot turn wrote to the item; a gone item keeps nothing. */
  recordBotTurn(turn: Omit<BotItemBotTurnRecord, 'endedAt'>): void {
    if (!this.readOnly && this.get(turn.itemUid)) {
      this.transaction(() => upsertBotItemTurn(this.db, turn))
    }
  }

  hasBotTurnsToEnd(sessionId: string, turnId: string): boolean {
    return !this.readOnly && hasBotItemTurnsToEnd(this.db, sessionId, turnId)
  }

  /** A bot session's turn ended: its rows end with it. */
  endBotTurn(end: Parameters<typeof endBotItemTurns>[1]): void {
    if (!this.readOnly) {
      this.transaction(() => endBotItemTurns(this.db, end))
    }
  }

  /** Open turns no longer running whose end was never heard. */
  closeLostBotTurns(
    turns: readonly Pick<BotItemBotTurnRecord, 'itemUid' | 'sessionId' | 'turnId'>[]
  ): void {
    if (!this.readOnly && turns.length > 0) {
      this.transaction(() => turns.forEach((turn) => closeLostBotItemTurn(this.db, turn)))
    }
  }

  recordOfflineGap(from: number, to: number): void {
    if (!this.readOnly && to > from) {
      this.transaction(() => insertHostOfflineGap(this.db, from, to))
    }
  }

  prFeedbackRouteLinks = () => this.prFeedback.routeLinks()
  prFeedbackAdmit = (input: PrFeedbackObjectInput) => this.prFeedback.admit(input)
  prFeedbackSettle = (...args: Parameters<PrFeedbackTables['settle']>) =>
    this.prFeedback.settle(...args)
  prFeedbackHeld = () => this.prFeedback.heldObjects()
  prFeedbackForget = (...args: Parameters<PrFeedbackTables['forget']>) =>
    this.prFeedback.forget(...args)
  prFeedbackOutcome = (...args: Parameters<PrFeedbackTables['objectOutcome']>) =>
    this.prFeedback.objectOutcome(...args)
  prFeedbackReadUntil = (botId: string, subject: string) =>
    this.prFeedback.readUntil(botId, subject)
  prFeedbackMarkRead = (botId: string, subject: string, until: number) =>
    this.prFeedback.markRead(botId, subject, until)
  prFeedbackForgetRoute = (botId: string, subject: string) =>
    this.prFeedback.forgetRoute(botId, subject)
  prIntentBegin = (...args: Parameters<PrFeedbackIntents['begin']>) => this.prIntents.begin(...args)
  prIntentSettle = (...args: Parameters<PrFeedbackIntents['settle']>) =>
    this.prIntents.settle(...args)
  prIntentGet = (...args: Parameters<PrFeedbackIntents['get']>) => this.prIntents.get(...args)
  prIntentReceiptFor = (...args: Parameters<PrFeedbackIntents['receiptFor']>) =>
    this.prIntents.receiptFor(...args)
  prIntentsOnSubject = (...args: Parameters<PrFeedbackIntents['onSubject']>) =>
    this.prIntents.onSubject(...args)
  prIntentsPendingBefore = (...args: Parameters<PrFeedbackIntents['pendingBefore']>) =>
    this.prIntents.pendingBefore(...args)
  prFeedbackLoop = (...args: Parameters<PrFeedbackIntents['loop']>) => this.prIntents.loop(...args)
  prFeedbackBotPost = (...args: Parameters<PrFeedbackBotPosts['record']>) =>
    this.prBotPosts.record(...args)
  prFeedbackSaveLoop = (...args: Parameters<PrFeedbackIntents['saveLoop']>) =>
    this.prIntents.saveLoop(...args)
  prWatchByPr = (prSubject: string) => this.prWatches.byPr(prSubject)
  prWatchArm = (input: BotPrWatchArmInput) => this.prWatches.arm(input)
  prWatchUpdate = (botId: string, prSubject: string, patch: BotPrWatchPatch) =>
    this.prWatches.update(botId, prSubject, patch)
  prWatchMarkTerminal = (
    prSubject: string,
    reason: 'merged' | 'closed',
    eventKey: string | null,
    now = Date.now()
  ) => this.prWatches.markTerminal(prSubject, reason, eventKey, now)
  prWatchSync = (scope: BotPrWatchSyncScope, now = Date.now()) => this.prWatches.sync(scope, now)
  prWatchForgetBot = (botId: string) => this.prWatches.forgetBot(botId)

  /** A bot moved here from another profile: its rows as they were, or why they can't be. */
  importTransplant(rows: BotItemsTransplantRows, dryRun: boolean): BotItemsTransplantResult {
    if (this.readOnly && !dryRun) {
      throw new Error('A newer Orca wrote this items file; update Orca before importing a bot.')
    }
    return importBotItemsTransplant(this.db, (write) => this.transaction(write), rows, dryRun)
  }

  /** Atomically releases a deleted bot's holds, owed mail, open items, and PR watches. */
  forgetBot(
    botId: string,
    now = Date.now()
  ): { closedItems: number; clearedOwedMail: number; deletedPrWatches: boolean } {
    if (this.readOnly) {
      return { closedItems: 0, clearedOwedMail: 0, deletedPrWatches: false }
    }
    const byOwner = 'item_uid IN (SELECT uid FROM items WHERE owner_bot_id = ?)'
    return this.transaction(() => {
      const clearedOwedMail = Number(
        this.db
          .prepare(`UPDATE item_events SET mail = NULL WHERE mail = 'owed' AND ${byOwner}`)
          .run(botId).changes
      )
      const closedItems = Number(
        this.db
          .prepare(
            `UPDATE items SET status = 'canceled', question_event = NULL, wait_event = NULL, snoozed_until = NULL,
               close_note = 'Bot deleted', closed_at = ?, updated_at = ?, version = version + 1
             WHERE owner_bot_id = ? AND status NOT IN ('done', 'canceled')`
          )
          .run(now, now, botId).changes
      )
      this.db.prepare(`DELETE FROM active_item_links WHERE ${byOwner}`).run(botId)
      if (hasKeptWaitingAsks(this.db)) {
        this.db.prepare(`DELETE FROM item_waiting_asks WHERE ${byOwner}`).run(botId)
      }
      return { closedItems, clearedOwedMail, deletedPrWatches: this.prWatches.deleteBotRows(botId) }
    })
  }

  shrinkMemory(): void {
    if (!this.db.isTransaction) {
      try {
        this.db.pragma('shrink_memory')
      } catch {
        // Best-effort release of idle SQLite page cache.
      }
    }
  }
}
