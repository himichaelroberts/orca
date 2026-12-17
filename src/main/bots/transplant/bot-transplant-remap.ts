// What changes when a bot's state lands in another profile: its home and profile paths, and the ids of
// the chats the import recreates. Pure, so the import and its dry run read the same answers.
import { isAbsolute, join, relative, sep } from 'node:path'
import {
  BOT_TRANSPLANT_CITED_FOLDERS,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'

export type BotTransplantRemap = {
  /** Old absolute path prefix to new, longest first so a nested prefix wins. */
  paths: readonly (readonly [string, string])[]
  /** Old chat session id to the id its recreated chat takes. Chats not recreated keep their id. */
  sessions: ReadonlyMap<string, string>
}

export function botTransplantRemap(input: {
  source: { userDataPath: string; homePath: string; linkedSkillsPath: string }
  target: { userDataPath: string; homePath: string; linkedSkillsPath: string }
  sessions?: ReadonlyMap<string, string>
}): BotTransplantRemap {
  const pairs: [string, string][] = [
    [input.source.homePath, input.target.homePath],
    [input.source.linkedSkillsPath, input.target.linkedSkillsPath],
    ...BOT_TRANSPLANT_CITED_FOLDERS.map((folder): [string, string] => [
      join(input.source.userDataPath, folder),
      join(input.target.userDataPath, folder)
    ])
  ]
  return {
    paths: pairs.filter(([from, to]) => from !== to).sort((a, b) => b[0].length - a[0].length),
    sessions: input.sessions ?? new Map()
  }
}

/** A path under a remapped folder, moved; any other path unchanged. */
export function remapPath(remap: BotTransplantRemap, path: string): string {
  for (const [from, to] of remap.paths) {
    const rel = relative(from, path)
    if (rel === '') {
      return to
    }
    if (!rel.startsWith('..') && !isAbsolute(rel)) {
      return join(to, rel)
    }
  }
  return path
}

/** Every occurrence of a remapped folder or a recreated chat's id inside free text, such as an item
 *  event's JSON. A prefix only matches at a path boundary, so `/bots/sounder` never rewrites
 *  `/bots/sounder-2`; chat ids are UUIDs, unique wherever they appear. */
export function remapText(remap: BotTransplantRemap, text: string): string {
  let out = text
  for (const [from, to] of remap.sessions) {
    out = out.split(from).join(to)
  }
  for (const [from, to] of remap.paths) {
    if (!out.includes(from)) {
      continue
    }
    out = out.replace(
      new RegExp(
        `${escapeRegExp(from)}(?=$|[${escapeRegExp(sep)}"'\\s\\\\\`)\\]>,;:]|\\.(?:$|\\s))`,
        'g'
      ),
      to.replace(/\$/g, '$$$$')
    )
  }
  return out
}

/** A row with every string column's paths remapped and its chat columns moved to recreated chats. */
export function remapRow(
  remap: BotTransplantRemap,
  row: BotTransplantRow,
  chatColumns: readonly string[] = []
): BotTransplantRow {
  const out: BotTransplantRow = {}
  for (const [column, value] of Object.entries(row)) {
    if (chatColumns.includes(column) && typeof value === 'string') {
      out[column] = remap.sessions.get(value) ?? value
    } else {
      out[column] = typeof value === 'string' ? remapText(remap, value) : value
    }
  }
  return out
}

/** A copied symlink's new target: a link into a remapped folder follows it, any other is kept. */
export function remapSymlinkTarget(remap: BotTransplantRemap, target: string): string {
  return isAbsolute(target) ? remapPath(remap, target) : target
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
