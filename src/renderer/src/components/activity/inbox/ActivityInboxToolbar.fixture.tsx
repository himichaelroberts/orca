import { defineFixture } from '@/component-fixtures/component-fixture'
import { ActivityInboxToolbar } from './ActivityInboxToolbar'
import type { ActivityInboxStatusFilter } from './activity-inbox-filters'

// The Reviews and My PRs chips side by side, in a wide panel and a narrow sidebar band.
function toolbar(width: number, statusFilter: ActivityInboxStatusFilter) {
  return defineFixture({
    width,
    render: () => (
      <div className="bg-background py-1">
        <ActivityInboxToolbar
          pickedCount={0}
          pickableCount={6}
          readCount={2}
          pickedHasRead={false}
          pickedHasUnread={false}
          pickedHasClearable={false}
          unreadsOnly={false}
          onUnreadsOnlyChange={() => {}}
          statusFilter={statusFilter}
          onStatusFilterChange={() => {}}
          onSearchQueryChange={() => {}}
          onPickAll={() => {}}
          onPickPreset={() => {}}
          onBulk={() => {}}
          reviewCount={3}
          myPrsCount={1}
        />
      </div>
    )
  })
}

export const wide = toolbar(420, 'all')
export const wideMine = toolbar(420, 'mine')
export const narrow = toolbar(260, 'all')
export const narrowMine = toolbar(260, 'mine')
export const narrowest = toolbar(220, 'all')
export const narrowestMine = toolbar(220, 'mine')
