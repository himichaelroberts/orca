import { existsSync } from 'node:fs'
import { mkdir, readdir } from 'node:fs/promises'
import { copyPath } from '../../../shared/copy-path'
import { dirname, join, relative, sep } from 'node:path'
import { claudeProjectBucketScopePrefixes } from '../../../shared/claude/claude-project-dir-encoding'
import {
  BOT_TRANSPLANT_PATHS as P,
  botTransplantRows,
  isBotTransplantRow,
  type BotTransplantRow,
  type BotTransplantSession
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import { snapshotDatabase } from './bot-transplant-export-sources'
import { copyTree, findFile, isFile } from './bot-transplant-export-files'

/** The bot's chats: session records whose workspace is the bot's home. */
export async function exportSessions(input: {
  userData: string
  staging: string
  snapshot: string
  homePath: string
  workspaceId: string
  claudeProjectsDirs: readonly string[]
  codexSessionsDirs: readonly string[]
}): Promise<BotTransplantSession[]> {
  const path = join(input.userData, 'agent-session-domain.db')
  if (!existsSync(path)) {
    return []
  }
  const db = await snapshotDatabase(path, join(input.snapshot, 'agent-session-domain.db'))
  let rows: BotTransplantRow[]
  try {
    rows = botTransplantRows(
      db
        .prepare(
          `SELECT r.session_id, r.record_json, r.adopted_native_id AS native_id,
                EXISTS (SELECT 1 FROM agent_session_tabs t WHERE t.session_id = r.session_id) AS tabbed
           FROM agent_session_records r
          WHERE json_extract(r.record_json, '$.location.workspaceId') = ?
          ORDER BY json_extract(r.record_json, '$.createdAt')`
        )
        .all(input.workspaceId)
    )
  } finally {
    db.close()
  }
  const sessions: BotTransplantSession[] = []
  for (const row of rows) {
    const parsed: unknown = JSON.parse(String(row.record_json))
    const record = isBotTransplantRow(parsed) ? parsed : {}
    const provider = String(record.provider)
    const nativeId = typeof row.native_id === 'string' && row.native_id ? row.native_id : null
    let transcript: string | null = null
    if (nativeId && provider === 'claude') {
      transcript = await copyClaudeTranscript(input, nativeId)
    } else if (nativeId && provider === 'codex') {
      transcript = await copyCodexRollout(input, nativeId)
    }
    sessions.push({
      sessionId: String(row.session_id),
      provider,
      nativeId,
      title: typeof record.conversationName === 'string' ? record.conversationName : null,
      tabbed: row.tabbed === 1,
      launchDirectory: typeof record.launchDirectory === 'string' ? record.launchDirectory : null,
      transcript
    })
  }
  return sessions
}

async function copyClaudeTranscript(
  input: { staging: string; homePath: string; claudeProjectsDirs: readonly string[] },
  sessionId: string
): Promise<string | null> {
  const homeBuckets = new Set(claudeProjectBucketScopePrefixes(input.homePath))
  for (const projects of input.claudeProjectsDirs) {
    const buckets = await readdir(projects).catch((): string[] => [])
    // The home folder's own bucket first; a chat started elsewhere may sit in another.
    const ordered = [
      ...buckets.filter((b) => homeBuckets.has(b)),
      ...buckets.filter((b) => !homeBuckets.has(b))
    ]
    for (const bucket of ordered) {
      const file = join(projects, bucket, `${sessionId}.jsonl`)
      if (!(await isFile(file))) {
        continue
      }
      const target = `${P.claudeTranscripts}/${sessionId}.jsonl`
      await mkdir(join(input.staging, P.claudeTranscripts), { recursive: true })
      await copyPath(file, join(input.staging, target), { errorOnExist: true, force: false })
      // Subagent transcripts and tool results live in a sibling folder named for the session.
      await copyTree(
        join(projects, bucket, sessionId),
        join(input.staging, P.claudeTranscripts, sessionId)
      )
      return target
    }
  }
  return null
}

async function copyCodexRollout(
  input: { staging: string; codexSessionsDirs: readonly string[] },
  threadId: string
): Promise<string | null> {
  for (const root of input.codexSessionsDirs) {
    const found = await findFile(root, (name) => name.endsWith(`${threadId}.jsonl`), 4)
    if (found) {
      const target = `${P.codexTranscripts}/${relative(root, found).split(sep).join('/')}`
      await mkdir(dirname(join(input.staging, target)), { recursive: true })
      await copyPath(found, join(input.staging, target), { errorOnExist: true, force: false })
      return target
    }
  }
  return null
}
