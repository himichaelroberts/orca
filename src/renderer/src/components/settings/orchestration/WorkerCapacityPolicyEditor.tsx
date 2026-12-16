import { useState } from 'react'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { TUI_AGENT_DISPLAY_NAMES } from '../../../../../shared/agent-launch/catalog/tui-agent-display-names'
import { Button } from '../../ui/button'
import { Label } from '../../ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '../../ui/select'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import {
  workerCapacityModelOptions,
  type WorkerCapacityCandidate,
  type WorkerCapacityModelOption,
  type WorkerCapacityPolicy
} from '../../../../../shared/orchestration/worker-capacity-policy'
import { useTranslate } from '../../../i18n/use-translate'

async function saveWorkerCapacityPolicy(
  onSave: (policy: WorkerCapacityPolicy) => Promise<void>,
  policy: WorkerCapacityPolicy,
  setSaving: (saving: boolean) => void
): Promise<void> {
  setSaving(true)
  try {
    await onSave(policy)
  } finally {
    setSaving(false)
  }
}

export type WorkerCapacityListedModels = Partial<
  Record<WorkerCapacityCandidate['agent'], readonly string[]>
>

export function WorkerCapacityPolicyEditor({
  policy,
  disabled,
  note,
  listedModels,
  onSave
}: {
  policy: WorkerCapacityPolicy
  disabled: boolean
  note?: string
  /** Model ids the host's finished listing names, per agent; absent when it has none. */
  listedModels?: WorkerCapacityListedModels
  onSave: (policy: WorkerCapacityPolicy) => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState(() => ({
    ...policy,
    candidates: policy.candidates.map((candidate) => ({
      ...candidate,
      rowKey: createNonSecureContextUuid()
    }))
  }))
  const normalized = {
    ...draft,
    candidates: draft.candidates.map(({ agent, model }) => ({ agent, model: model.trim() }))
  }
  const [saving, setSaving] = useState(false)
  const valid =
    (!draft.enabled || draft.candidates.length > 0) &&
    draft.candidates.every((c) => c.model.trim().length > 0)
  const locked = disabled || saving
  return (
    <div className="space-y-3 py-3">
      <SettingsSwitchRow
        label={t('settings.workerCapacity.title', 'Choose workers by available capacity')}
        description={
          note ??
          t(
            'settings.workerCapacity.description',
            'For new Chat workers, choose from the routes below using this host’s fresh subscription usage. Explicit launch choices and existing workers keep their target.'
          )
        }
        checked={draft.enabled}
        disabled={locked}
        onChange={() => setDraft({ ...draft, enabled: !draft.enabled })}
        setting="workerCapacityPolicy"
      />
      <p className="text-xs text-muted-foreground">
        {t(
          'settings.workerCapacity.order',
          'Add eligible agent and model pairs in tie order. Leave the switch off to use these pairs only with --capacity auto.'
        )}
      </p>
      {draft.candidates.map((candidate, index) => (
        <div key={candidate.rowKey} className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`capacity-agent-${index}`}>
              {t('settings.workerCapacity.agent', 'Agent')}
            </Label>
            <Select
              value={candidate.agent}
              disabled={locked}
              onValueChange={(value) => {
                if (value !== 'claude' && value !== 'codex') {
                  return
                }
                setDraft({
                  ...draft,
                  candidates: draft.candidates.map((c, i) =>
                    i === index && c.agent !== value ? { ...c, agent: value, model: '' } : c
                  )
                })
              }}
            >
              <SelectTrigger id={`capacity-agent-${index}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claude">{TUI_AGENT_DISPLAY_NAMES.claude}</SelectItem>
                <SelectItem value="codex">{TUI_AGENT_DISPLAY_NAMES.codex}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <Label htmlFor={`capacity-model-${index}`}>
              {t('settings.workerCapacity.model', 'Model')}
            </Label>
            <Select
              value={candidate.model}
              disabled={locked}
              onValueChange={(value) => {
                setDraft({
                  ...draft,
                  candidates: draft.candidates.map((c, i) =>
                    i === index ? { ...c, model: value } : c
                  )
                })
              }}
            >
              <SelectTrigger id={`capacity-model-${index}`} className="w-full">
                <SelectValue
                  placeholder={t('settings.workerCapacity.modelPlaceholder', 'Choose a model')}
                />
              </SelectTrigger>
              <SelectContent>
                <WorkerCapacityModelItems
                  options={workerCapacityModelOptions(
                    candidate.agent,
                    listedModels?.[candidate.agent],
                    candidate.model
                  )}
                  hostListed={listedModels?.[candidate.agent] !== undefined}
                />
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="ghost"
            disabled={locked}
            onClick={() =>
              setDraft({ ...draft, candidates: draft.candidates.filter((_, i) => i !== index) })
            }
          >
            {t('settings.workerCapacity.remove', 'Remove')}
          </Button>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        {t(
          'settings.workerCapacity.support',
          'Requires Chat mode, a managed account and a model verified on this host. Supports standard Claude families and Codex gpt-5.5 / gpt-5.2-codex. Unknown quota pools and remote execution routes are refused.'
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={locked || draft.candidates.length >= 16}
          onClick={() =>
            setDraft({
              ...draft,
              candidates: [
                ...draft.candidates,
                { agent: 'claude', model: '', rowKey: createNonSecureContextUuid() }
              ]
            })
          }
        >
          {t('settings.workerCapacity.add', 'Add route')}
        </Button>
        <Button
          disabled={locked || !valid || JSON.stringify(normalized) === JSON.stringify(policy)}
          onClick={() => saveWorkerCapacityPolicy(onSave, normalized, setSaving)}
        >
          {t('settings.workerCapacity.save', 'Save routes')}
        </Button>
      </div>
    </div>
  )
}

function WorkerCapacityModelItems({
  options,
  hostListed
}: {
  options: readonly WorkerCapacityModelOption[]
  hostListed: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const groups = [
    {
      status: 'listed',
      label: t('settings.workerCapacity.listedGroup', 'Listed on this host')
    },
    {
      status: 'supported',
      label: hostListed
        ? t('settings.workerCapacity.unlistedGroup', 'Not listed on this host yet')
        : t('settings.workerCapacity.supportedGroup', 'Supported models')
    },
    {
      status: 'unsupported',
      label: t('settings.workerCapacity.unsupportedGroup', 'Saved, not supported')
    }
  ] as const
  return (
    <>
      {groups.map((group) => {
        const items = options.filter((option) => option.status === group.status)
        return items.length ? (
          <SelectGroup key={group.status}>
            <SelectLabel>{group.label}</SelectLabel>
            {items.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ) : null
      })}
    </>
  )
}
