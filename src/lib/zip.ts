import { promises as fs } from 'node:fs'

export interface ZipValidation {
  ok: boolean
  error?: string
  entries: number
  totalUncompressed: number
  totalCompressed: number
}

const EOCD_SIG = 0x06054b50
const CD_SIG = 0x02014b50
const LIMITS = {
  maxEntries: 20_000,
  maxUncompressed: 4 * 1024 * 1024 * 1024, // 4 GB declared uncompressed ceiling
  maxRatio: 100, // aggregate compression ratio ceiling
  ratioFloorBytes: 10 * 1024 * 1024, // ratio only applies above 10 MB
  maxCentralDirBytes: 32 * 1024 * 1024,
}

// Validates a ZIP archive without extracting it. Reads only the end record and
// the central directory to inspect entry count, declared sizes and names.
export async function validateZipFile(filePath: string): Promise<ZipValidation> {
  const fail = (error: string): ZipValidation => ({ ok: false, error, entries: 0, totalUncompressed: 0, totalCompressed: 0 })
  let handle: fs.FileHandle | undefined
  try {
    handle = await fs.open(filePath, 'r')
    const stat = await handle.stat()
    if (stat.size < 22) return fail('File is too small to be a ZIP archive.')

    // Local file header signature at the start.
    const head = Buffer.alloc(4)
    await handle.read(head, 0, 4, 0)
    if (head.readUInt32LE(0) !== 0x04034b50) return fail('File is not a ZIP archive.')

    const tailLen = Math.min(stat.size, 22 + 65535)
    const tail = Buffer.alloc(tailLen)
    await handle.read(tail, 0, tailLen, stat.size - tailLen)
    let eocd = -1
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG) {
        const commentLen = tail.readUInt16LE(i + 20)
        if (i + 22 + commentLen <= tailLen) { eocd = i; break }
      }
    }
    if (eocd < 0) return fail('ZIP end record not found.')

    const diskNumber = tail.readUInt16LE(eocd + 4)
    const cdDisk = tail.readUInt16LE(eocd + 6)
    const entriesDisk = tail.readUInt16LE(eocd + 8)
    const entriesTotal = tail.readUInt16LE(eocd + 10)
    const cdSize = tail.readUInt32LE(eocd + 12)
    const cdOffset = tail.readUInt32LE(eocd + 16)

    if (diskNumber !== 0 || cdDisk !== 0) return fail('Multi-volume ZIP archives are not allowed.')
    if (entriesDisk !== entriesTotal) return fail('Corrupt ZIP entry count.')
    if (entriesTotal === 0) return fail('ZIP archive is empty.')
    if (entriesTotal > LIMITS.maxEntries) return fail(`ZIP archive has too many entries (limit ${LIMITS.maxEntries}).`)
    if (cdOffset === 0xffffffff || cdSize === 0xffffffff) return fail('ZIP64 archives are not supported.')
    if (cdSize > LIMITS.maxCentralDirBytes) return fail('ZIP central directory is too large.')
    if (cdOffset + cdSize > stat.size) return fail('ZIP central directory is out of bounds.')

    const cd = Buffer.alloc(cdSize)
    await handle.read(cd, 0, cdSize, cdOffset)

    let pos = 0
    let totalUncompressed = 0
    let totalCompressed = 0
    let count = 0
    while (pos + 46 <= cd.length && count < entriesTotal) {
      if (cd.readUInt32LE(pos) !== CD_SIG) return fail('Corrupt ZIP central directory.')
      const flags = cd.readUInt16LE(pos + 8)
      const compressed = cd.readUInt32LE(pos + 20)
      const uncompressed = cd.readUInt32LE(pos + 24)
      const nameLen = cd.readUInt16LE(pos + 28)
      const extraLen = cd.readUInt16LE(pos + 30)
      const commentLen = cd.readUInt16LE(pos + 32)
      if (pos + 46 + nameLen > cd.length) return fail('Corrupt ZIP entry name.')
      const name = cd.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
      if (flags & 0x1) return fail('Encrypted ZIP archives are not supported.')
      if (compressed === 0xffffffff || uncompressed === 0xffffffff) return fail('ZIP64 entries are not supported.')
      if (name.includes('\0')) return fail('ZIP entry name contains invalid characters.')
      const normalized = name.replace(/\\/g, '/')
      if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.split('/').includes('..')) {
        return fail('ZIP contains an unsafe path.')
      }
      totalUncompressed += uncompressed
      totalCompressed += compressed
      if (totalUncompressed > LIMITS.maxUncompressed) return fail('ZIP expands beyond the allowed size.')
      pos += 46 + nameLen + extraLen + commentLen
      count++
    }
    if (count !== entriesTotal) return fail('Corrupt ZIP central directory.')

    if (totalUncompressed > LIMITS.ratioFloorBytes && totalUncompressed / Math.max(totalCompressed, 1) > LIMITS.maxRatio) {
      return fail('ZIP compression ratio is too high (possible ZIP bomb).')
    }
    return { ok: true, entries: count, totalUncompressed, totalCompressed }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return fail('Uploaded file was not found.')
    return fail('Could not read ZIP archive.')
  } finally {
    await handle?.close()
  }
}
