import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import type { BotEffectiveInstructions } from '../../shared/bots/bot-shared-instructions'
import { getRuntimeMetadataPath } from '../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import { runCliMain } from '../cli-main'

const INSTRUCTIONS: BotEffectiveInstructions = {
  bot: { id: 'bot:scout', name: 'Scout', agent: 'claude' },
  sections: [
    {
      source: 'shared',
      label: 'Shared: Conventions',
      path: '/p/conv/.agents/INSTRUCTIONS.md',
      text: '## Shared: Conventions\n\nBe brief.'
    },
    { source: 'soul', label: 'SOUL.md', text: '## SOUL.md\n\nScout.' }
  ],
  bundles: [{ repoId: 'r-conv', name: 'Conventions', status: 'loaded' }],
  conflicts: []
}

it('runs bot instructions and bot link against the host and prints their results', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'orca-bot-instructions-'))
  const windows = process.platform === 'win32'
  const endpoint = windows
    ? `\\\\.\\pipe\\orca-bot-instructions-${randomUUID()}`
    : join(profile, 'runtime.sock')
  const runtimeId = 'bot-instructions-test-runtime'
  const calls: { method: string; params?: Record<string, unknown> }[] = []
  const server = createServer((socket) => {
    socket.setEncoding('utf8')
    let input = ''
    socket.on('data', (chunk: string) => {
      input += chunk
      if (!input.endsWith('\n')) {
        return
      }
      const request: { id: string; method: string; params?: Record<string, unknown> } =
        JSON.parse(input)
      calls.push({ method: request.method, params: request.params })
      const results: Record<string, unknown> = {
        'bots.list': { bots: [{ id: 'bot:scout', name: 'Scout', agent: 'claude' }] },
        'bots.instructions': INSTRUCTIONS,
        'bots.skillProjects.link': {
          bot: { id: 'bot:scout', name: 'Scout' },
          project: { id: 'r-conv', name: 'Conventions' },
          changed: true,
          skillProjects: ['r-conv']
        }
      }
      const meta = { id: request.id, _meta: { runtimeId } }
      socket.end(`${JSON.stringify({ ...meta, ok: true, result: results[request.method] })}\n`)
    })
  })
  const originalExitCode = process.exitCode
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubEnv('ORCA_USER_DATA_PATH', profile)
  vi.stubEnv('ORCA_SESSION_TOOL_TOKEN', undefined)
  vi.stubEnv('ORCA_TERMINAL_HANDLE', undefined)
  try {
    server.listen(endpoint)
    await once(server, 'listening')
    await writeFile(
      getRuntimeMetadataPath(profile),
      JSON.stringify({
        runtimeId,
        pid: process.pid,
        authToken: 'fixture',
        startedAt: 1,
        transports: [{ kind: windows ? 'named-pipe' : 'unix', endpoint }]
      }),
      { mode: 0o600 }
    )
    const run = async (...args: string[]) => {
      process.exitCode = undefined
      await runCliMain(['bot', ...args, '--bot', 'scout', '--environment', 'local'], profile)
      return String(output.mock.lastCall?.[0])
    }

    expect(await run('instructions', '--sources')).toBe(
      [
        '── Shared: Conventions  (/p/conv/.agents/INSTRUCTIONS.md)\n## Shared: Conventions\n\nBe brief.',
        '── SOUL.md\n## SOUL.md\n\nScout.',
        'Linked projects:\n- Conventions: loaded'
      ].join('\n\n')
    )
    expect(calls.at(-1)).toEqual({ method: 'bots.instructions', params: { botId: 'bot:scout' } })

    expect(await run('link', '--project', 'Conventions')).toContain(
      'Linked Conventions to Scout (1 linked).'
    )
    expect(calls.at(-1)).toEqual({
      method: 'bots.skillProjects.link',
      params: { botId: 'bot:scout', project: 'Conventions' }
    })
  } finally {
    process.exitCode = originalExitCode
    output.mockRestore()
    vi.unstubAllEnvs()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(profile, { recursive: true })
  }
})
