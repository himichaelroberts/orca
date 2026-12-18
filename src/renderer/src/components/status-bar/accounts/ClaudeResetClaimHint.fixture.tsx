import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatResetCreditExpiry } from '../usage/provider-usage-panel'
import { ProviderIdentityCard } from './ProviderIdentityCard'
import { CodexResetCredits } from './CodexResetCredits'
import { ClaudeResetClaimHint } from './ClaudeResetClaimHint'

const NOW = Date.now()
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const claude: ProviderRateLimits = {
  provider: 'claude',
  planType: 'max',
  session: {
    usedPercent: 44,
    windowMinutes: 300,
    resetsAt: NOW + 2 * HOUR,
    resetDescription: null
  },
  weekly: {
    usedPercent: 31,
    windowMinutes: 10080,
    resetsAt: NOW + 3 * DAY,
    resetDescription: null
  },
  updatedAt: NOW - 30_000,
  error: null,
  status: 'ok',
  rateLimitResetCredits: { availableCount: 3, nextExpiresAt: NOW + 81 * DAY },
  claudeResetGrants: {
    exhausted: [],
    grants: [
      { id: 's1', kind: 'session', clears: ['five_hour'], resetsLeft: 2, endsAt: NOW + 81 * DAY },
      { id: 'w1', kind: 'weekly', clears: ['seven_day'], resetsLeft: 1, endsAt: NOW + 90 * DAY }
    ]
  },
  usageMetadata: {
    readingAccount: { accountId: 'claude-active', runtime: 'host', wslDistro: null }
  }
}

// Resets held while below every limit: no Use reset button, so the card says where to use one.
export const belowLimit = defineFixture({
  width: 460,
  render: () => (
    <div className="bg-background p-4">
      <div className="w-[400px] rounded-lg border border-border bg-popover p-2.5">
        <ProviderIdentityCard
          p={claude}
          accountLabel="alice@example.test"
          usagePercentageDisplay="used"
          footer={
            <CodexResetCredits
              resetCreditCount={3}
              resetCreditExpiry={formatResetCreditExpiry(NOW + 81 * DAY, 3)}
              canRedeemReset={false}
              isRedeemingReset={false}
              onReset={() => {}}
              claimHint={<ClaudeResetClaimHint />}
            />
          }
        />
      </div>
    </div>
  )
})
