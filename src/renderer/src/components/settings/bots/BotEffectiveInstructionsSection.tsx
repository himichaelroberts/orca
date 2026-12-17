// Read-only: what a new chat of the bot is told, section by section with where each came from.
import { useEffect, useState } from 'react'
import { ChevronRight, LoaderCircle, TriangleAlert } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useTranslate } from '@/i18n/use-translate'
import { callBotRpc, type BotRef } from '@/lib/bot-hosts'
import {
  BOT_SHARED_INSTRUCTIONS_FILE,
  formatBotInstructionConflict,
  formatBotSharedBundleStatus,
  type BotEffectiveInstructions,
  type BotInstructionSection
} from '../../../../../shared/bots/bot-shared-instructions'
import { SettingsInsetGroup } from '../../bots/settings-view/BotSettingsRows'

type Read =
  | { state: 'loading' }
  | { state: 'ready'; value: BotEffectiveInstructions }
  | { state: 'failed' }

function useEffectiveInstructions(bot: BotRef): Read {
  const [read, setRead] = useState<Read>({ state: 'loading' })
  const { hostId, id } = bot
  useEffect(() => {
    let live = true
    setRead({ state: 'loading' })
    void callBotRpc<BotEffectiveInstructions>({ hostId }, 'bots.instructions', { botId: id }).then(
      (value) => live && setRead({ state: 'ready', value }),
      () => live && setRead({ state: 'failed' })
    )
    return () => {
      live = false
    }
  }, [hostId, id])
  return read
}

function SectionRow({ section }: { section: BotInstructionSection }): React.JSX.Element {
  return (
    <div data-inset-row="" className="px-3">
      <Collapsible>
        <CollapsibleTrigger variant="row">
          <span className="flex shrink-0 items-center gap-2">
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
            <span>{section.label}</span>
          </span>
          {section.path ? (
            <span
              className="min-w-0 flex-1 truncate text-right font-mono text-2xs font-normal text-muted-foreground"
              title={section.path}
            >
              {section.path}
            </span>
          ) : null}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mb-2.5 scrollbar-sleek max-h-80 overflow-auto rounded-md bg-foreground/[0.045] p-2 font-mono text-2xs leading-[17px] whitespace-pre-wrap dark:bg-background/50">
            {section.text}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}

export function BotEffectiveInstructionsSection({ bot }: { bot: BotRef }): React.JSX.Element {
  const t = useTranslate()
  const read = useEffectiveInstructions(bot)
  if (read.state === 'loading') {
    return (
      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <LoaderCircle className="size-3.5 animate-spin" />
        {t('settings.bots.instructions.loading', 'Reading instructions…')}
      </p>
    )
  }
  if (read.state === 'failed') {
    return (
      <p className="px-1 text-xs text-muted-foreground">
        {t(
          'settings.bots.instructions.failed',
          'Couldn’t read the instructions from the bot’s computer.'
        )}
      </p>
    )
  }
  const { sections, bundles, conflicts } = read.value
  return (
    <div className="space-y-4">
      <p className="px-1 text-xs leading-5 text-muted-foreground">
        {t(
          'settings.bots.instructions.about',
          'What a new chat is told, in order. Each linked project’s {{file}} comes before SOUL.md; SOUL.md wins over a shared bundle and a later bundle over an earlier one. Running chats get edits on their next turn.',
          { file: BOT_SHARED_INSTRUCTIONS_FILE }
        )}
      </p>
      {conflicts.length > 0 ? (
        <SettingsInsetGroup title={t('settings.bots.instructions.conflicts', 'Possible conflicts')}>
          {conflicts.map((conflict) => (
            <div
              key={`${conflict.bundle}\n${conflict.heading}\n${conflict.soulHeading}`}
              data-inset-row=""
              className="flex items-start gap-2 px-3 py-2 text-xs leading-5 text-status-warning-text"
            >
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              <span>{formatBotInstructionConflict(conflict)}</span>
            </div>
          ))}
        </SettingsInsetGroup>
      ) : null}
      {bundles.length > 0 ? (
        <SettingsInsetGroup title={t('settings.bots.instructions.linked', 'Linked projects')}>
          {bundles.map((bundle) => (
            <div
              key={bundle.repoId}
              data-inset-row=""
              className="px-3 py-2 text-xs text-muted-foreground"
            >
              {formatBotSharedBundleStatus(bundle)}
            </div>
          ))}
        </SettingsInsetGroup>
      ) : null}
      <SettingsInsetGroup title={t('settings.bots.instructions.sections', 'Sections')}>
        {sections.map((section) => (
          <SectionRow key={`${section.source}\n${section.label}`} section={section} />
        ))}
      </SettingsInsetGroup>
    </div>
  )
}
