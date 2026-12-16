import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { workerSubscriptionWitness } from './worker-capacity-subscription-witness'

it('invalidates subscription attribution for custom providers, project config, auth env and changed config', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-capacity-witness-'))
  const home = join(root, 'account')
  const workspace = join(root, 'workspace')
  const account = { variable: 'CODEX_HOME', path: home }
  await mkdir(home)
  await mkdir(workspace)
  const witness = (env: NodeJS.ProcessEnv = {}) =>
    workerSubscriptionWitness('codex', account, workspace, env, root)
  try {
    await writeFile(join(home, 'config.toml'), 'model_provider = "openai"\n')
    const before = await witness()
    expect(before).toMatch(/^[a-f0-9]{64}$/)
    expect(await witness({ OPENAI_API_KEY: 'fixture-key' })).toBeUndefined()
    expect(await witness({ openai_api_key: 'fixture-key' })).toBeUndefined()
    await mkdir(join(workspace, '.codex'))
    await writeFile(join(workspace, '.codex/config.toml'), 'model = "gpt-5.5"\n')
    expect(await witness()).toBeUndefined()
    await rm(join(workspace, '.codex'), { recursive: true })
    await writeFile(join(home, 'config.toml'), 'model_provider = "custom"\n')
    expect(await witness()).toBeUndefined()
    await writeFile(join(home, 'config.toml'), 'model_provider = "openai"\nmodel = "gpt-5.5"\n')
    expect(await witness()).not.toBe(before)
    await writeFile(
      join(home, 'config.toml'),
      '[model_providers.openai]\nbase_url = "https://fixture.invalid"\n'
    )
    expect(await witness()).toBeUndefined()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
