import { ExternalLink } from 'lucide-react'
import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

// Anthropic's documented place to redeem a limit reset (support article 17007452).
export const CLAUDE_USAGE_SETTINGS_URL = 'https://claude.ai/settings/usage'

export function ClaudeResetClaimHint(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mt-1.5 space-y-1">
      <div>
        {t(
          'auto.components.status.bar.StatusBar.claudeResetClaimSteps',
          'To use one now: claude.ai › Settings › Usage › Reset for free, signed in as this account. At a limit, Use reset appears here.'
        )}
      </div>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-sm text-2xs text-foreground/80 underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
        onClick={(event) => {
          // Why system: the claude.ai sign-in that can redeem lives in the user's own browser.
          openAppHttpLink(CLAUDE_USAGE_SETTINGS_URL, { event, destination: 'system' })
        }}
      >
        {t(
          'auto.components.status.bar.StatusBar.claudeResetOpenUsageSettings',
          'Open usage settings'
        )}
        <ExternalLink className="size-3" />
      </button>
    </div>
  )
}
