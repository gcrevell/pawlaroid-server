import { createHash, randomUUID } from 'node:crypto'
import { open, rm, type FileHandle } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { HttpError } from '../api/http-error.ts'
import { incomingDir } from './photos-dir.ts'

export interface DeclaredFile {
  size: number
  sha256: string
}

export async function receiveFile(req: IncomingMessage, photosDir: string, declared: DeclaredFile): Promise<string> {
  const path = join(incomingDir(photosDir), randomUUID())
  const file = await open(path, 'wx')
  try {
    try {
      await writeBody(req, file, declared)
      await file.sync()
    } finally {
      await file.close()
    }
  } catch (err) {
    await rm(path, { force: true })
    throw err
  }
  return path
}

async function writeBody(req: IncomingMessage, file: FileHandle, { size, sha256 }: DeclaredFile): Promise<void> {
  const hash = createHash('sha256')
  let received = 0
  for await (const chunk of bodyOf(req)) {
    received += chunk.length
    if (received > size) throw new HttpError(413, 'The file is larger than its declared size.', { Connection: 'close' }, 'body_too_long')
    hash.update(chunk)
    await file.appendFile(chunk)
  }
  if (received < size) throw new HttpError(400, 'The file is smaller than its declared size.', {}, 'size_mismatch')
  if (hash.digest('hex') !== sha256) throw new HttpError(422, "The file didn't match its checksum.", {}, 'checksum_mismatch')
}

async function* bodyOf(req: IncomingMessage): AsyncGenerator<Buffer, void> {
  try {
    // Stopping early for a 413 leaves the request open, so the answer can still be sent on its connection.
    yield* req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>
  } catch {
    // Nobody is left to read this answer, but createApp logs any error that isn't an HttpError.
    throw new HttpError(400, 'The connection closed before the whole file arrived.', { Connection: 'close' })
  }
}
