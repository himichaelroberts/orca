// The chats a transplant brings along: each tabbed chat with a copied Claude transcript or Codex rollout
// gets a new Orca session id here, and its transcript is put where this Orca's agent looks for it, so
// adopting the provider conversation into the new home folder finds it.
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { encodeClaudeProjectPath } from '../../../shared/claude/claude-project-dir-encoding'
import {
  BOT_TRANSPLANT_PATHS as P,
  type BotTransplantManifest
} from '../../../shared/bots/transplant/bot-transplant-bundle'

export type BotTransplantChat = {
  from: string
  to: string
  provider: 'claude' | 'codex'
  nativeId: string
  title: string | null
  /** The transcript's path in the bundle. */
  transcript: string
}

/** Tabbed chats only: the role chats. Background and worker chats stay with the source as history. */
export function planTransplantedChats(
  manifest: BotTransplantManifest,
  newId: () => string
): BotTransplantChat[] {
  return manifest.sessions.flatMap((session) => {
    const { provider, nativeId, transcript } = session
    if (!session.tabbed || !nativeId || !transcript) {
      return []
    }
    if (provider !== 'claude' && provider !== 'codex') {
      return []
    }
    return [
      { from: session.sessionId, to: newId(), provider, nativeId, title: session.title, transcript }
    ]
  })
}

export type TranscriptHomes = {
  /** This Orca's Claude `projects` folder. */
  claudeProjects: string
  /** This Orca's Codex `sessions` folder. */
  codexSessions: string
}

/** Copies each chat's transcript in. A Claude transcript goes to the new home's project bucket with
 *  its sidecar folder; a Codex rollout keeps its dated path and is left alone when one is there. */
export async function placeTranscripts(input: {
  bundleRoot: string
  manifest: BotTransplantManifest
  chats: readonly BotTransplantChat[]
  homePath: string
  homes: TranscriptHomes
}): Promise<string[]> {
  const placed: string[] = []
  const bucket = join(input.homes.claudeProjects, encodeClaudeProjectPath(input.homePath))
  for (const chat of input.chats) {
    if (chat.provider === 'claude') {
      const sidecar = `${P.claudeTranscripts}/${chat.nativeId}/`
      const files = input.manifest.files.filter(
        (file) => file.path === chat.transcript || file.path.startsWith(sidecar)
      )
      for (const file of files) {
        const to = join(bucket, file.path.slice(P.claudeTranscripts.length + 1))
        if (await copyNew(join(input.bundleRoot, file.path), to)) {
          placed.push(to)
        }
      }
    } else {
      const to = join(
        input.homes.codexSessions,
        chat.transcript.slice(P.codexTranscripts.length + 1)
      )
      if (await copyNew(join(input.bundleRoot, chat.transcript), to)) {
        placed.push(to)
      }
    }
  }
  return placed
}

/** False when the file is already there: the source and this Orca can share one agent home. */
async function copyNew(from: string, to: string): Promise<boolean> {
  if (
    await lstat(to).then(
      () => true,
      () => false
    )
  ) {
    return false
  }
  await mkdir(dirname(to), { recursive: true })
  await copyFile(from, to, constants.COPYFILE_EXCL)
  return true
}
