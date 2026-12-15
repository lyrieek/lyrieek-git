import fs from 'node:fs'
import path from 'node:path'
import { runGit } from './git.js'

export interface RepoStatsBreakdownItem {
  key: string
  files: number
  lines: number
  bytes: number
}

export interface RepoStatsLargestFile {
  path: string
  bytes: number
  lines: number | null
}

export interface RepoStats {
  totalFiles: number
  textFiles: number
  binaryFiles: number
  missingFiles: number
  totalLines: number
  totalBytes: number
  extensions: RepoStatsBreakdownItem[]
  directories: RepoStatsBreakdownItem[]
  largestFiles: RepoStatsLargestFile[]
  generatedAt: string
}

const STAT_CONCURRENCY = 16
const LARGEST_LIMIT = 10

const BINARY_EXTENSIONS = new Set([
  // Images
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.ico',
  '.icns',
  '.tif',
  '.tiff',
  '.avif',
  '.heic',
  '.heif',
  '.psd',
  '.ai',
  '.sketch',
  '.fig',
  '.raw',
  '.cr2',
  '.nef',
  '.dds',
  '.tga',
  // Audio & Video
  '.mp3',
  '.wav',
  '.ogg',
  '.flac',
  '.aac',
  '.m4a',
  '.wma',
  '.opus',
  '.mp4',
  '.mkv',
  '.avi',
  '.mov',
  '.wmv',
  '.flv',
  '.webm',
  '.m4v',
  // Fonts
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  // Archives & Packages
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.bz2',
  '.xz',
  '.7z',
  '.rar',
  '.zst',
  '.lz4',
  '.cab',
  '.dmg',
  '.iso',
  '.apk',
  '.ipa',
  '.deb',
  '.rpm',
  '.msi',
  '.nupkg',
  '.whl',
  '.jar',
  '.war',
  '.ear',
  // Executables & Compiled binaries
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.dat',
  '.node',
  '.wasm',
  '.class',
  '.pyc',
  '.pyo',
  '.o',
  '.obj',
  '.a',
  '.lib',
  '.pdb',
  '.exp',
  '.suo',
  '.user',
  // Documents & Databases
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.epub',
  '.sqlite',
  '.sqlite3',
  '.db',
  '.mdb',
  '.accdb',
  '.parquet',
  '.arrow',
  // 3D & Game assets
  '.glb',
  '.gltf',
  '.fbx',
  '.blend',
  '.unitypackage',
  '.uasset',
  '.pak',
])

interface FileStatResult {
  relPath: string
  bytes: number
  lines: number | null
  binary: boolean
}

function extensionOf(relPath: string): string {
  const normalized = relPath.replaceAll('\\', '/')
  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1)
  const dotIndex = baseName.lastIndexOf('.')
  if (dotIndex <= 0) return '(无扩展名)'
  const extension = baseName.slice(dotIndex).toLowerCase()
  return extension.length > 1 ? extension : '(无扩展名)'
}

function topDirectoryOf(relPath: string): string {
  const normalized = relPath.replaceAll('\\', '/')
  const slashIndex = normalized.indexOf('/')
  if (slashIndex === -1) return '根目录'
  return `${normalized.slice(0, slashIndex)}/`
}

async function countTextFile(fullPath: string, fallbackBytes: number): Promise<{ bytes: number; lines: number | null; binary: boolean }> {
  let bytes = 0
  let newlineCount = 0
  let lastByte = -1
  let hasNulByte = false

  try {
    for await (const chunk of fs.createReadStream(fullPath)) {
      const buffer = chunk as Buffer
      bytes += buffer.length
      if (buffer.length > 0) lastByte = buffer.at(-1) ?? -1
      if (!hasNulByte && buffer.includes(0)) {
        hasNulByte = true
        break
      }
      for (const byte of buffer) {
        if (byte === 10) newlineCount++
      }
    }
  } catch {
    return { bytes: fallbackBytes, lines: null, binary: true }
  }

  if (hasNulByte) return { bytes: fallbackBytes, lines: null, binary: true }
  const lines = bytes === 0 ? 0 : newlineCount + (lastByte === 10 ? 0 : 1)
  return { bytes, lines, binary: false }
}

async function statTrackedFile(base: string, relPath: string): Promise<FileStatResult | null> {
  const fullPath = path.resolve(base, relPath)
  const relativeToBase = path.relative(base, fullPath)
  if (relativeToBase.startsWith('..') || path.isAbsolute(relativeToBase)) return null

  const stat = await fs.promises.lstat(fullPath).catch(() => null)
  if (!stat) return null

  if (!stat.isFile()) {
    return { relPath, bytes: stat.size, lines: null, binary: true }
  }

  if (BINARY_EXTENSIONS.has(extensionOf(relPath))) {
    return { relPath, bytes: stat.size, lines: null, binary: true }
  }

  const counted = await countTextFile(fullPath, stat.size)
  return { relPath, bytes: counted.bytes, lines: counted.lines, binary: counted.binary }
}

function compareBreakdown(a: RepoStatsBreakdownItem, b: RepoStatsBreakdownItem): number {
  if (b.lines !== a.lines) return b.lines - a.lines
  if (b.bytes !== a.bytes) return b.bytes - a.bytes
  if (b.files !== a.files) return b.files - a.files
  return a.key.localeCompare(b.key)
}

export interface ReadRepoStatsOptions {
  trackedOnly?: boolean
}

export async function readRepoStats(base: string, options: ReadRepoStatsOptions = {}): Promise<RepoStats> {
  const trackedOnly = options.trackedOnly ?? true
  const lsArgs = trackedOnly ? ['ls-files', '-z', '--cached'] : ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
  const result = await runGit(lsArgs, { cwd: base, allowFailure: true, timeout: 60_000 })
  const rawPaths = result.exitCode === 0 ? result.stdout.split('\0').filter(Boolean) : []
  const relPaths = trackedOnly ? rawPaths : [...new Set(rawPaths)]

  const extensionMap = new Map<string, RepoStatsBreakdownItem>()
  const directoryMap = new Map<string, RepoStatsBreakdownItem>()
  const largest: RepoStatsLargestFile[] = []

  let textFiles = 0
  let binaryFiles = 0
  let missingFiles = 0
  let totalLines = 0
  let totalBytes = 0

  function addToMap(map: Map<string, RepoStatsBreakdownItem>, key: string, lines: number, bytes: number) {
    const existing = map.get(key)
    if (existing) {
      existing.files++
      existing.lines += lines
      existing.bytes += bytes
    } else {
      map.set(key, { key, files: 1, lines, bytes })
    }
  }

  for (let i = 0; i < relPaths.length; i += STAT_CONCURRENCY) {
    const batch = relPaths.slice(i, i + STAT_CONCURRENCY)
    const stats = await Promise.all(batch.map((relPath) => statTrackedFile(base, relPath)))
    for (const item of stats) {
      if (!item) {
        missingFiles++
        continue
      }
      const lines = item.lines ?? 0
      if (item.binary) binaryFiles++
      else textFiles++
      totalLines += lines
      totalBytes += item.bytes
      if (!item.binary && lines > 0) {
        addToMap(extensionMap, extensionOf(item.relPath), lines, item.bytes)
      }
      addToMap(directoryMap, topDirectoryOf(item.relPath), lines, item.bytes)
      largest.push({ path: item.relPath, bytes: item.bytes, lines: item.lines })
    }
  }

  const sortedLargest = largest.toSorted((a, b) => b.bytes - a.bytes)

  return {
    totalFiles: relPaths.length,
    textFiles,
    binaryFiles,
    missingFiles,
    totalLines,
    totalBytes,
    extensions: [...extensionMap.values()].toSorted(compareBreakdown),
    directories: [...directoryMap.values()].toSorted(compareBreakdown),
    largestFiles: sortedLargest.slice(0, LARGEST_LIMIT),
    generatedAt: new Date().toISOString(),
  }
}
