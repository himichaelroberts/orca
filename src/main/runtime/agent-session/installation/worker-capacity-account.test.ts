import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import { readWorkerCapacityAccount } from './worker-capacity-account'

afterEach(() => vi.unstubAllEnvs())

it('names why a Codex route is refused and admits the default configuration under home', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-capacity-account-'))
  const home = join(root, 'home')
  const accountHome = join(root, 'codex-account')
  const workspace = join(home, 'orca-fork-dev', 'capacity-test')
  await mkdir(join(home, '.codex'), { recursive: true })
  await mkdir(accountHome)
  await mkdir(workspace, { recursive: true })
  await writeFile(join(home, '.codex/config.toml'), 'model = "gpt-5.5"\n')
  vi.stubEnv('HOME', home)
  const readingAccount = { accountId: 'managed', runtime: 'host', wslDistro: null }
  let source: { home: string; provenance: string } | null = {
    home: accountHome,
    provenance: 'codex'
  }
  const reading = { provider: 'codex', usageMetadata: { readingAccount } }
  const service = {
    usageReadingAccount: () => source,
    usageReading: () => reading,
    requestUsageReading: async () => {}
  }
  const managed = { id: 'managed', email: 'fixture@example.invalid', managedHomePath: accountHome }
  const read = (settings: Record<string, unknown>) =>
    readWorkerCapacityAccount(
      'codex',
      {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixture covers the reading fields this path reads.
        rateLimits: () => service as never,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixture covers the settings fields this path reads.
        settings: () => ({ codexManagedAccounts: [managed], ...settings }) as never,
        shellEnvironment: async () => ({}),
        shellEnvironmentRevision: () => 0,
        claudeLaunchEnv: () => ({})
      },
      async () => ({ variable: 'CODEX_HOME', path: accountHome }),
      workspace,
      {}
    )
  try {
    expect(await read({ agentDefaultArgs: { codex: '--approve-for-me' } })).toMatchObject({
      account: readingAccount
    })
    expect(await read({ agentDefaultArgs: { codex: '--profile work' } })).toEqual({
      refusal: 'custom_args'
    })
    expect(await read({ agentCmdOverrides: { codex: '/opt/codex' } })).toEqual({
      refusal: 'custom_command'
    })
    expect(await read({ codexManagedAccounts: [] })).toEqual({ refusal: 'not_managed' })
    expect(await read({ pausedAccounts: { codex: ['managed'] } })).toEqual({ refusal: 'paused' })
    await mkdir(join(workspace, '.codex'))
    await writeFile(join(workspace, '.codex/config.toml'), 'profile = "work"\n')
    expect(await read({})).toEqual({
      refusal: 'project_config',
      path: join(workspace, '.codex/config.toml')
    })
    await rm(join(workspace, '.codex'), { recursive: true })
    source = null
    expect(await read({})).toEqual({ refusal: 'no_reading' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
