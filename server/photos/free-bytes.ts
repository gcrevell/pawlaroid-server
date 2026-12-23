import { statfs } from 'node:fs/promises'

// bavail is the space an ordinary user can use, which is less than bfree where the system keeps some back for root, and it counts blocks of frsize.
// A file system that can't say how much is free (it fails, or reports no blocks at all, as a FUSE mount without its own statfs does) doesn't stop uploads: one that really is full still fails the write.
export async function freeBytes(dir: string): Promise<number> {
  try {
    const { blocks, bavail, frsize, bsize } = await statfs(dir)
    // Node before 26.1 has no frsize.
    return blocks === 0 ? Infinity : bavail * (frsize ?? bsize)
  } catch {
    return Infinity
  }
}
