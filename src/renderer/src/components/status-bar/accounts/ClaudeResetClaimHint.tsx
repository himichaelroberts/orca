import { ExternalLink } from 'lucide-react'
import React from 'react'
import { useTranslate } from '@/i18n/use-translate'

// Anthropic's documented place to redeem a limit reset (support article 17007452).
export const CLAUDE_USAGE_SETTINGS_URL = 'https://claude.ai/settings/usage'

export function ClaudeResetClaimHint({
  wrapLink
}: {
  wrapLink?: (link: React.ReactElement) => React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const link = (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-sm text-2xs text-foreground/80 underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
      onClick={() => {
        void Promise.resolve(window.api.shell.openUrl(CLAUDE_USAGE_SETTINGS_URL)).catch(
          () => undefined
        )
      }}
    >
      {t(
        'auto.components.status.bar.StatusBar.claudeResetOpenUsageSettings',
        'Open usage settings'
      )}
      <ExternalLink className="size-3" />
    </button>
  )
  return (
    <div className="mt-1.5 space-y-1">
      <div>
        {t(
          'auto.components.status.bar.StatusBar.claudeResetClaimSteps',
          'To use one now: claude.ai › Settings › Usage › Reset for free, signed in as this account. At a limit, Use reset appears here.'
        )}
      </div>
      {wrapLink ? wrapLink(link) : link}
    </div>
  )
}
