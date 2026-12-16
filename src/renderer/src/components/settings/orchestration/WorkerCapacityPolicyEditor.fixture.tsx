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

/** The model menu open: host-listed models first, then supported ones the host hasn't listed, then a saved unknown id. */
export const modelMenu = defineFixture({
  width: 640,
  render: () => (
    <WorkerCapacityPolicyEditor
      policy={{
        version: 1,
        enabled: true,
        candidates: [
          { agent: 'claude', model: 'sonnet' },
          { agent: 'claude', model: 'claude-sonet-4' }
        ]
      }}
      disabled={false}
      listedModels={{
        claude: ['opus', 'sonnet', 'claude-opus-5-5', 'default'],
        codex: ['gpt-5.5']
      }}
      onSave={async () => {}}
    />
  ),
  interact: async (frame) => {
    frame.querySelector('#capacity-model-0')?.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerType: 'mouse'
      })
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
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
