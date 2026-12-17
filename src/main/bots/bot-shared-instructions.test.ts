import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Repo } from '../../shared/repository/repo-types'
import { buildBotPreamble, botPreambleSections } from './bot-preamble'
import { readBotSharedBundles } from './bot-shared-instructions'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function project(id: string, name: string, instructions?: string): Promise<Repo> {
  const path = await mkdtemp(join(tmpdir(), `bundle-${id}-`))
  dirs.push(path)
  if (instructions !== undefined) {
    await mkdir(join(path, '.agents'), { recursive: true })
    await writeFile(join(path, '.agents', 'INSTRUCTIONS.md'), instructions)
  }
  return { id, path, displayName: name, badgeColor: '#737373', addedAt: 1 }
}

describe('preamble order', () => {
  it('puts Tools, Shared bundles in link order, SOUL, MEMORY, then Rules', () => {
    const preamble = buildBotPreamble({
      name: 'Scout',
      agent: 'claude',
      soul: 'SOUL TEXT',
      memory: '- 2026-12-17 a fact',
      shared: [
        { repoId: 'a', name: 'First', path: '/a', text: 'FIRST TEXT' },
        { repoId: 'b', name: 'Second', path: '/b', text: 'SECOND TEXT' }
      ]
    })
    const at = (needle: string) => {
      const index = preamble.indexOf(needle)
      expect(index, needle).toBeGreaterThanOrEqual(0)
      return index
    }
    const order = [
      at('## Tools'),
      at('SOUL.md wins over a shared bundle, a later bundle wins over an earlier one'),
      at('## Shared: First\n\nFIRST TEXT'),
      at('## Shared: Second\n\nSECOND TEXT'),
      at('## SOUL.md\n\nSOUL TEXT'),
      at('## MEMORY.md'),
      at('## Rules')
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('adds nothing for a bot with no bundles', () => {
    const input = { name: 'Scout', agent: 'claude' as const, soul: 'S', memory: null }
    expect(buildBotPreamble({ ...input, shared: [] })).toBe(buildBotPreamble(input))
    expect(buildBotPreamble(input)).not.toContain('Shared')
  })

  it('labels each section with its source and file', () => {
    const sections = botPreambleSections({
      name: 'Scout',
      agent: 'claude',
      soul: null,
      memory: null,
      folder: '/home/scout',
      shared: [{ repoId: 'a', name: 'Conventions', path: '/c/.agents/INSTRUCTIONS.md', text: 'x' }]
    })
    expect(sections.map((s) => [s.source, s.label, s.path ?? null])).toEqual([
      ['orca', 'Orca', null],
      ['orca-tools', 'Orca Tools (built in)', null],
      ['shared-precedence', 'Orca: how shared bundles rank', null],
      ['shared', 'Shared: Conventions', '/c/.agents/INSTRUCTIONS.md'],
      ['soul', 'SOUL.md', join('/home/scout', 'SOUL.md')],
      ['name', 'Orca: your name', null],
      ['memory', 'MEMORY.md', join('/home/scout', 'MEMORY.md')],
      ['orca-rules', 'Orca Rules (built in)', null]
    ])
  })
})

describe('readBotSharedBundles', () => {
  it('reads each linked project in link order, with unique names and a status for every link', async () => {
    const later = await project('later', 'Rules', '## Markers\n\nUse 🕒.\n')
    const earlier = await project('earlier', 'Rules', 'Be brief.')
    const skillsOnly = await project('skills', 'Skills only')
    const empty = await project('empty', 'Empty', '  \n')
    const remote: Repo = {
      ...(await project('remote', 'Remote', 'x')),
      executionHostId: 'ssh:box'
    }
    const read = await readBotSharedBundles(
      { skillProjects: ['earlier', 'skills', 'later', 'empty', 'remote', 'gone'] },
      [later, earlier, skillsOnly, empty, remote]
    )
    expect(read.failed).toBe(false)
    expect(read.bundles.map((b) => [b.repoId, b.name, b.text])).toEqual([
      ['earlier', 'Rules', 'Be brief.'],
      ['later', 'Rules (2)', '## Markers\n\nUse 🕒.']
    ])
    expect(read.statuses.map((s) => [s.repoId, s.status])).toEqual([
      ['earlier', 'loaded'],
      ['skills', 'none'],
      ['later', 'loaded'],
      ['empty', 'none'],
      ['remote', 'remote'],
      ['gone', 'missing']
    ])
  })

  it('never loads an instruction file that is a link', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'bundle-outside-'))
    dirs.push(outside)
    await writeFile(join(outside, 'secret.md'), 'SECRET')
    const linked = await project('linked', 'Linked')
    await mkdir(join(linked.path, '.agents'), { recursive: true })
    await symlink(join(outside, 'secret.md'), join(linked.path, '.agents', 'INSTRUCTIONS.md'))
    const read = await readBotSharedBundles({ skillProjects: ['linked'] }, [linked])
    expect(read.bundles).toEqual([])
    expect(read.statuses).toEqual([{ repoId: 'linked', name: 'Linked', status: 'unreadable' }])
  })
})
