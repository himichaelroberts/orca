import { defineFixture } from '../../../component-fixtures/component-fixture'
import { WorkerCapacityPolicyEditor } from './WorkerCapacityPolicyEditor'

export const configured = defineFixture({
  width: 640,
  render: () => (
    <WorkerCapacityPolicyEditor
      policy={{
        version: 1,
        enabled: true,
        candidates: [
          { agent: 'claude', model: 'opus' },
          { agent: 'codex', model: 'gpt-5.5' }
        ]
      }}
      disabled={false}
      onSave={async () => {}}
    />
  )
})

export const olderHost = defineFixture({
  width: 320,
  render: () => (
    <WorkerCapacityPolicyEditor
      policy={{ version: 1, enabled: false, candidates: [] }}
      disabled
      note="Update Orca on this host to configure worker capacity routing."
      onSave={async () => {}}
    />
  )
})
