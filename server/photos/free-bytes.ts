import { statfs } from 'node:fs/promises'

// bavail is the space an ordinary user can use, which is less than bfree where the system keeps some back for root.
// A file system that can't say how much is free doesn't stop uploads: one that really is full still fails the write.
export async function freeBytes(dir: string): Promise<number> {
  try {
    const { bavail, bsize } = await statfs(dir)
    return bavail * bsize
  } catch {
    return Infinity
  }
}
