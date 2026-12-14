# Worker capacity routing

The owner configures eligible routes in **Settings → Orchestration**, on the host selected in Settings. Add agent/model pairs in tie order and save. The switch opts fresh workers into automatic routing by default. Leave it off to opt in per dispatch:

```sh
orca orchestration worker-start --environment local --spec 'Describe the task' --worktree current --capacity auto
```

`--capacity fixed` stops inheritance for that dispatch. Any explicit `--agent`, `--model` or `--effort` retains its existing interpretation and bypasses automatic routing. Retries, follow-ups and existing-terminal attachments keep their original target. Model and effort validation still uses the normal launcher.

The initial supported lane is native **Chat** workers on the executing host, using its currently selected managed Claude or Codex account. Set Chat mode in the host's agent settings first. Folder workspaces use normal workspace resolution; ambiguous folders refuse. Terminal, SSH, WSL and federated automatic routes refuse before allocation because this stage cannot prove their launch-account binding. A directly connected runtime on another computer may evaluate its own native route; the viewing desktop's readings are never used. Older hosts lack the versioned capability and refuse the CLI opt-in.

Supported subscription pool mappings are Claude's Opus, Sonnet, Haiku and Fable aliases and versioned family IDs, plus Codex `gpt-5.5` and `gpt-5.2-codex`. Other Codex models, custom Claude names, extended-context variants and unknown pools refuse until their quota mapping is supported. Every candidate must also appear in a completed, fresh execution-host model listing. A new worktree cannot use a workspace-specific listing from its parent.

Capacity uses successful, account-attributed cached readings from the execution host's existing rate-limit service, at most five minutes old. Refresh usage on that host before retrying an unknown/stale route. The service must identify the selected managed account and subscription pool. System Default, API-key billing, partial/error readings, cooldowns, paused accounts and crossed resets are ineligible. Both short and weekly subscription windows are required; Fable also requires its model window. Paid balances add no capacity. Automatic launches explicitly use standard speed (Claude Fast off, Codex default service tier), and dispatch retries inherit that choice. Custom executable/argument overrides, custom provider/auth settings and project-level provider configuration are unsupported; their readings cannot authorize an automatic route. Configuration changes invalidate admission.

The resolver compares worst-window utilization, prefers candidates below 90%, then picks the least-used candidate below 100%; ties follow configured order. No eligible candidate raises `worker_capacity_unavailable` with specific reasons and any known next reset, before creating a dispatch, worker or worktree. The receipt records requested/effective choices and `launch.capacity` with the decision reason, usage, observation time and quota pool. CLI output shows the actual effective agent/model and reason.

Decisions use the existing mutation request fingerprint and persisted dispatch launch receipt. A retry replays or reconciles that operation; it does not rank again or launch on another provider after uncertain acceptance. Explicit dispatch retries inherit the persisted effective model. Admission checks the account/settings witness again before allocation and at the later create/send boundaries. A later loss of attribution returns the existing launch failure/recovery receipt, including resources already allocated. A structured-route refusal cannot fall back to a terminal. Capacity observations reserve no quota.

The policy is a profile-local, versioned optional setting (`workerCapacityPolicy`, version 1). Only owner desktop settings can change it; agent RPC and CLI writes are refused. With the setting absent or disabled, existing defaults apply. No SQLite migration, account selection, permissions, review policy, bot/chat automatic routing or schedule behavior changes.
