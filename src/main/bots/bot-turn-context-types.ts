import type { StructuredAgentSessionTurnContext } from '../native-chat/agent-session-wire/structured-agent-session-turn-context'
import type { AgentJournalTurnOpenerRows } from '../../shared/agent-session/journal/agent-session-journal-turn-opener'
import type { BotHomeFiles } from './bot-preamble'
import type { BotLaunchedRules } from './bot-turn-rules-update'
import type { BotSharedBundle } from '../../shared/bots/bot-shared-instructions'

export type BotTurnContext = StructuredAgentSessionTurnContext & {
  /** The session's agent started; `delivered` when its instructions carried these files, `resumed`
   *  when it carries on its earlier conversation. */
  launched: (
    sessionId: string,
    botId: string,
    folder: string,
    files: BotHomeFiles,
    delivered: boolean,
    rules: BotLaunchedRules,
    resumed: boolean
  ) => void
  /** The launch's linked instruction bundles; `delivered` when its instructions carried them. */
  sharedLaunched: (
    sessionId: string,
    bundles: readonly BotSharedBundle[],
    delivered: boolean
  ) => void
  /** The launch's linked-skills section; `delivered` when its instructions carried it. */
  linkedSkillsLaunched: (sessionId: string, section: string | null, delivered: boolean) => void
}

export type BotFirstRun = {
  /** The first-run rules for this session's next turn; null when its bot isn't in first run there. */
  rules: (botId: string, sessionId: string) => string | null
  /** A turn there ended; first run ends when its owner opened it (`ownerOpened`). */
  turnEnded: (
    botId: string,
    sessionId: string,
    journal: AgentJournalTurnOpenerRows,
    turnId: string
  ) => void
}

export type Held = string | null | undefined
