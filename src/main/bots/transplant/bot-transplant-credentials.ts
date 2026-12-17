// A transplanted bot's tool credentials. Each is sealed bound to its home folder and filed under that
// path's hash, so a moved home opens none of them until they are sealed again for the new folder.
import { lstat, readFile } from 'node:fs/promises'
import { writeSecureFileAsync } from '../../../shared/secure-storage/secure-file-async-write'
import {
  parseStoredFile,
  sealEntry,
  serializeStoredFile,
  type Stored
} from '../bot-tool-credential-envelope'
import { botToolCredentialsPath, botToolCredentialsTransaction } from '../bot-tool-credentials'

/**
 * Seals each credential this host can open again for `toFolder`, in that folder's own file, which
 * must not exist yet. The old file stays. `unopened`: entries this host cannot open (another app's
 * key, or an older layout), whose tools need signing in again.
 */
export function rekeyBotToolCredentials(
  fromFolder: string,
  toFolder: string
): Promise<{ moved: string[]; unopened: string[] }> {
  return botToolCredentialsTransaction(toFolder, async () => {
    const text = await readFile(botToolCredentialsPath(fromFolder), 'utf8').catch(
      (error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
          return null
        }
        throw error
      }
    )
    const from = parseStoredFile(fromFolder, text)
    const stored: Stored = {}
    const unopened = [
      ...Object.keys(from.unparsedEnvelopes),
      ...Object.keys(from.olderLayout?.credentials ?? {})
    ]
    for (const [id, slot] of Object.entries(from.stored)) {
      if (slot.entry) {
        stored[id] = sealEntry(toFolder, id, slot.entry)
      } else {
        unopened.push(id)
      }
    }
    const moved = Object.keys(stored)
    const serialized = serializeStoredFile({ stored, unparsedEnvelopes: {}, olderLayout: null })
    if (serialized === null) {
      return { moved, unopened }
    }
    // Every write to this folder's file runs in this queue, and the folder was made by this import.
    const target = botToolCredentialsPath(toFolder)
    if (
      await lstat(target).then(
        () => true,
        () => false
      )
    ) {
      throw new Error(`${target} already exists; nothing was moved.`)
    }
    await writeSecureFileAsync(target, serialized, { durable: true })
    return { moved, unopened }
  })
}
