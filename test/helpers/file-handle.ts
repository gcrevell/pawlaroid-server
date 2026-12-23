import { open, type FileHandle } from 'node:fs/promises'

export async function fileHandlePrototype(): Promise<FileHandle> {
  const probe = await open(import.meta.filename)
  await probe.close()
  return Object.getPrototypeOf(probe) as FileHandle
}
