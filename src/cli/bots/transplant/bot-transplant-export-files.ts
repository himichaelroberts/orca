import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, mkdir, readdir, readFile, readlink } from 'node:fs/promises'
import { copyPath } from '../../../shared/copy-path'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import {
  BOT_TRANSPLANT_CITED_FOLDERS,
  BOT_TRANSPLANT_PATHS as P,
  type BotTransplantManifest
} from '../../../shared/bots/transplant/bot-transplant-bundle'

type Row = Record<string, unknown>

export async function copyTree(source: string, target: string): Promise<void> {
  if (!existsSync(source)) {
    return
  }
  await copyPath(source, target, {
    recursive: true,
    verbatimSymlinks: true,
    errorOnExist: true,
    force: false,
    filter: async (path) => {
      const entry = await lstat(path)
      return entry.isDirectory() || entry.isFile() || entry.isSymbolicLink()
    }
  })
}

/** Files under the profile's attachment folders that the bot's items cite by absolute path. */
export function citedProfileFiles(userData: string, rows: readonly Row[]): string[] {
  const cited = new Set<string>()
  for (const folder of BOT_TRANSPLANT_CITED_FOLDERS) {
    const prefix = `${userData}${sep}${folder}${sep}`
    const pattern = new RegExp(`${escapeRegExp(prefix)}[^"\\\\\\n\\r\\t\`)\\]>]+`, 'g')
    for (const row of rows) {
      for (const value of Object.values(row)) {
        if (typeof value !== 'string' || !value.includes(prefix)) {
          continue
        }
        for (const match of value.matchAll(pattern)) {
          cited.add(match[0].replace(/[.,;:'!?]+$/, ''))
        }
      }
    }
  }
  return [...cited].sort()
}

export async function copyCitedFiles(
  userData: string,
  staging: string,
  rows: readonly Row[]
): Promise<number> {
  let copied = 0
  for (const file of citedProfileFiles(userData, rows)) {
    const rel = relative(userData, resolve(file))
    if (rel.startsWith('..') || isAbsolute(rel) || !(await isFile(file))) {
      continue
    }
    const target = join(staging, P.files, rel)
    await mkdir(dirname(target), { recursive: true })
    await copyPath(file, target, { errorOnExist: false, force: false })
    copied += 1
  }
  return copied
}

export async function inventory(root: string): Promise<{
  files: BotTransplantManifest['files']
  symlinks: BotTransplantManifest['symlinks']
}> {
  const files: BotTransplantManifest['files'] = []
  const symlinks: BotTransplantManifest['symlinks'] = []
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      const rel = relative(root, path).split(sep).join('/')
      if (entry.isSymbolicLink()) {
        symlinks.push({ path: rel, target: await readlink(path) })
      } else if (entry.isDirectory()) {
        await walk(path)
      } else if (entry.isFile()) {
        const bytes = await readFile(path)
        files.push({
          path: rel,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          bytes: bytes.length
        })
      }
    }
  }
  await walk(root)
  files.sort((a, b) => a.path.localeCompare(b.path))
  symlinks.sort((a, b) => a.path.localeCompare(b.path))
  return { files, symlinks }
}

export async function isFile(path: string): Promise<boolean> {
  return lstat(path).then(
    (entry) => entry.isFile(),
    () => false
  )
}

export function isInside(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function findFile(
  dir: string,
  match: (name: string) => boolean,
  depth: number
): Promise<string | null> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (entry.isFile() && match(entry.name)) {
      return join(dir, entry.name)
    }
  }
  if (depth === 0) {
    return null
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = await findFile(join(dir, entry.name), match, depth - 1)
      if (found) {
        return found
      }
    }
  }
  return null
}
