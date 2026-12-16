import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { workerSubscriptionWitness } from './worker-capacity-subscription-witness'

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'orca-capacity-witness-'))
  const systemHome = join(root, 'home')
  const accountHome = join(root, 'account')
  const workspace = join(systemHome, 'dev', 'workspace')
  await mkdir(accountHome)
  await mkdir(workspace, { recursive: true })
  const write = async (path: string, text: string) => {
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, text)
  }
  return { root, systemHome, accountHome, workspace, write }
}

it('invalidates subscription attribution for custom providers, project config, auth env and changed config', async () => {
  const { root, systemHome, accountHome, workspace, write } = await fixture()
  const account = { variable: 'CODEX_HOME', path: accountHome }
  const witness = (env: NodeJS.ProcessEnv = {}, path = workspace) =>
    workerSubscriptionWitness('codex', account, path, env, systemHome)
  try {
    await write(join(accountHome, 'config.toml'), 'model_provider = "openai"\n')
    const before = await witness()
    expect(before).toEqual({ witness: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(await witness({ OPENAI_API_KEY: 'fixture-key' })).toEqual({ refusal: 'auth_env' })
    expect(await witness({ openai_api_key: 'fixture-key' })).toEqual({ refusal: 'auth_env' })
    // A project file that only picks a model changes no billing, so it no longer refuses.
    await write(join(workspace, '.codex/config.toml'), 'model = "gpt-5.5"\n')
    expect(await witness()).toEqual(before)
    await write(join(workspace, '.codex/config.toml'), 'model_provider = "custom"\n')
    expect(await witness()).toEqual({
      refusal: 'project_config',
      path: join(workspace, '.codex/config.toml')
    })
    await rm(join(workspace, '.codex'), { recursive: true })
    await write(join(accountHome, 'config.toml'), 'model_provider = "custom"\n')
    expect(await witness()).toEqual({
      refusal: 'provider_config',
      path: join(accountHome, 'config.toml')
    })
    await write(join(accountHome, 'config.toml'), 'model_provider = "openai"\nmodel = "gpt-5.5"\n')
    expect(await witness()).not.toEqual(before)
    await write(
      join(accountHome, 'config.toml'),
      '[model_providers.openai]\nbase_url = "https://fixture.invalid"\n'
    )
    expect(await witness()).toMatchObject({ refusal: 'provider_config' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('admits a workspace under a home whose user-level Claude and Codex config is subscription-only', async () => {
  const { root, systemHome, accountHome, workspace, write } = await fixture()
  try {
    await write(join(systemHome, '.claude/settings.json'), '{"model":"sonnet","hooks":{}}')
    await write(join(systemHome, '.claude/settings.local.json'), '{"permissions":{}}')
    await write(join(systemHome, '.codex/config.toml'), 'model = "gpt-5.5"\n')
    const claude = { variable: 'CLAUDE_CONFIG_DIR', path: accountHome }
    const codex = { variable: 'CODEX_HOME', path: accountHome }
    expect(await workerSubscriptionWitness('claude', claude, workspace, {}, systemHome)).toEqual({
      witness: expect.any(String)
    })
    expect(await workerSubscriptionWitness('codex', codex, workspace, {}, systemHome)).toEqual({
      witness: expect.any(String)
    })
    // An ancestor between home and the workspace that adds an auth helper still refuses.
    await write(join(systemHome, 'dev/.claude/settings.local.json'), '{"apiKeyHelper":"./key.sh"}')
    expect(await workerSubscriptionWitness('claude', claude, workspace, {}, systemHome)).toEqual({
      refusal: 'project_config',
      path: join(systemHome, 'dev/.claude/settings.local.json')
    })
    await write(
      join(systemHome, 'dev/.claude/settings.local.json'),
      '{"env":{"ANTHROPIC_BASE_URL":"https://fixture.invalid"}}'
    )
    expect(await workerSubscriptionWitness('claude', claude, workspace, {}, systemHome)).toEqual({
      refusal: 'project_config',
      path: join(systemHome, 'dev/.claude/settings.local.json')
    })
    await write(join(systemHome, 'dev/.claude/settings.local.json'), '{not json')
    expect(await workerSubscriptionWitness('claude', claude, workspace, {}, systemHome)).toEqual({
      refusal: 'project_config',
      path: join(systemHome, 'dev/.claude/settings.local.json')
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('gives sibling checkouts with the same benign project config the same witness', async () => {
  const { root, systemHome, accountHome, write } = await fixture()
  const account = { variable: 'CODEX_HOME', path: accountHome }
  try {
    const project = join(systemHome, 'repo')
    const worktree = join(systemHome, 'worktrees', 'repo-feature')
    await write(join(project, '.codex/config.toml'), 'model = "gpt-5.5"\n')
    await write(join(worktree, '.codex/config.toml'), 'model = "gpt-5.5"\n')
    const atProject = await workerSubscriptionWitness('codex', account, project, {}, systemHome)
    expect(atProject).toEqual({ witness: expect.any(String) })
    expect(await workerSubscriptionWitness('codex', account, worktree, {}, systemHome)).toEqual(
      atProject
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
