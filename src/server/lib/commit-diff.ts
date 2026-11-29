import { runGit } from './git.js'

const MAX_FILES = 100
const MAX_DIFF_LINES = 1000
const MAX_LINE_CHARS = 500
const SHOW_TIMEOUT = 30_000

export interface CommitDetailInfo {
  hash: string
  short: string
  author: string
  email: string
  date: string
  parents: string[]
  message: string
}

export interface CommitFileSummary {
  path: string
  origPath?: string
  status: string
  additions: number | null
  deletions: number | null
  binary: boolean
}

export interface CommitSummaryResult {
  commit: CommitDetailInfo
  totalFiles: number
  truncatedFiles: boolean
  files: CommitFileSummary[]
}

export interface ParsedDiffLine {
  type: 'context' | 'add' | 'del'
  oldLine: number | null
  newLine: number | null
  text: string
  truncated?: boolean
}

export interface ParsedDiffHunk {
  header: string
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  lines: ParsedDiffLine[]
}

export interface CommitFileDiffResult {
  path: string
  binary: boolean
  totalLines: number
  truncated: boolean
  hunks: ParsedDiffHunk[]
}

export interface ContextLineItem {
  lineNumber: number
  text: string
  truncated?: boolean
}

export interface ContextLinesResult {
  lines: ContextLineItem[]
  totalLines: number
  eof: boolean
}

function clipLine(raw: string, maxChars = MAX_LINE_CHARS): { text: string; truncated?: boolean } {
  if (raw.length <= maxChars) return { text: raw }
  return { text: raw.slice(0, maxChars), truncated: true }
}

function parseNameStatusZ(stdout: string): { path: string; origPath?: string; status: string }[] {
  const tokens = stdout.split('\0')
  const items: { path: string; origPath?: string; status: string }[] = []
  let idx = 0
  while (idx < tokens.length) {
    const rawStatus = tokens[idx]
    if (!rawStatus) {
      idx++
      continue
    }
    const status = rawStatus[0] ?? 'M'
    if (status === 'R' || status === 'C') {
      const origPath = tokens[idx + 1] ?? ''
      const nextPath = tokens[idx + 2] ?? ''
      if (nextPath) items.push({ status, origPath, path: nextPath })
      idx += 3
    } else {
      const filePath = tokens[idx + 1] ?? ''
      if (filePath) items.push({ status, path: filePath })
      idx += 2
    }
  }
  return items
}

function parseNumstatZ(stdout: string): Map<string, { additions: number | null; deletions: number | null; binary: boolean }> {
  const map = new Map<string, { additions: number | null; deletions: number | null; binary: boolean }>()
  const tokens = stdout.split('\0')
  let idx = 0
  while (idx < tokens.length) {
    const record = tokens[idx]
    if (!record) {
      idx++
      continue
    }
    const parts = record.split('\t')
    if (parts.length < 3) {
      idx++
      continue
    }
    const [addRaw, delRaw, restPath] = parts
    const binary = addRaw === '-' || delRaw === '-'
    const additions = binary ? null : Math.trunc(Number(addRaw))
    const deletions = binary ? null : Math.trunc(Number(delRaw))
    if (restPath === '') {
      // Rename entry in -z numstat: "\t\0orig\0new\0"
      const newPath = tokens[idx + 2] ?? ''
      if (newPath) map.set(newPath, { additions, deletions, binary })
      idx += 3
    } else {
      map.set(restPath, { additions, deletions, binary })
      idx += 1
    }
  }
  return map
}

export async function getCommitSummary(cwd: string, ref: string): Promise<CommitSummaryResult> {
  const [infoRes, statusRes, numstatRes] = await Promise.all([
    runGit(['show', '--no-patch', '--format=%H%x00%h%x00%an%x00%ae%x00%aI%x00%P%x00%B', ref], { cwd, timeout: SHOW_TIMEOUT }),
    runGit(['diff-tree', '--no-commit-id', '--name-status', '-r', '--root', '-M', '-z', ref], { cwd, timeout: SHOW_TIMEOUT }),
    runGit(['diff-tree', '--no-commit-id', '--numstat', '-r', '--root', '-M', '-z', ref], { cwd, timeout: SHOW_TIMEOUT }),
  ])

  const [hash = ref, short = ref, author = '', email = '', date = '', parentsRaw = '', ...msgParts] = infoRes.stdout.split('\0')
  const message = msgParts.join('\0').trimEnd()
  const parents = parentsRaw.trim() ? parentsRaw.trim().split(/\s+/u) : []

  const parsedFiles = parseNameStatusZ(statusRes.stdout)
  const numstats = parseNumstatZ(numstatRes.stdout)

  const totalFiles = parsedFiles.length
  const files: CommitFileSummary[] = parsedFiles.slice(0, MAX_FILES).map((item) => {
    const stat = numstats.get(item.path)
    const summary: CommitFileSummary = {
      path: item.path,
      status: item.status,
      additions: stat?.additions ?? null,
      deletions: stat?.deletions ?? null,
      binary: stat?.binary ?? false,
    }
    if (item.origPath) summary.origPath = item.origPath
    return summary
  })

  return {
    commit: { hash, short, author, email, date, parents, message },
    totalFiles,
    truncatedFiles: totalFiles > MAX_FILES,
    files,
  }
}

const HUNK_RE = /^@@ -(?<oldStart>\d+)(?:,(?<oldCount>\d+))? \+(?<newStart>\d+)(?:,(?<newCount>\d+))? @@(?<rest>.*)$/u

export async function getCommitFileDiff(
  cwd: string,
  ref: string,
  filePath: string,
  origPath?: string,
  maxLines = MAX_DIFF_LINES,
  maxChars = MAX_LINE_CHARS,
): Promise<CommitFileDiffResult> {
  const pathArgs = origPath ? [origPath, filePath] : [filePath]
  const res = await runGit(['show', '--no-color', '--format=', '-U3', '-M', ref, '--', ...pathArgs], {
    cwd,
    timeout: SHOW_TIMEOUT,
  })

  const rawLines = res.stdout.split('\n')
  const hunks: ParsedDiffHunk[] = []
  let currentHunk: ParsedDiffHunk | null = null
  let oldCursor = 0
  let newCursor = 0
  let totalLines = 0
  let truncated = false
  let binary = false

  for (const rawLine of rawLines) {
    if (rawLine.startsWith('Binary files ') || rawLine.startsWith('GIT binary patch')) {
      binary = true
      break
    }

    const hunkMatch = HUNK_RE.exec(rawLine)
    if (hunkMatch?.groups) {
      if (totalLines >= maxLines) {
        truncated = true
        break
      }
      const oldStart = Math.trunc(Number(hunkMatch.groups.oldStart))
      const oldCount = hunkMatch.groups.oldCount ? Math.trunc(Number(hunkMatch.groups.oldCount)) : 1
      const newStart = Math.trunc(Number(hunkMatch.groups.newStart))
      const newCount = hunkMatch.groups.newCount ? Math.trunc(Number(hunkMatch.groups.newCount)) : 1
      oldCursor = oldStart
      newCursor = newStart
      currentHunk = {
        header: rawLine,
        oldStart,
        oldCount,
        newStart,
        newCount,
        lines: [],
      }
      hunks.push(currentHunk)
      continue
    }

    if (!currentHunk) continue
    if (rawLine.startsWith(String.raw`\ No newline at end of file`)) continue

    if (totalLines >= maxLines) {
      truncated = true
      totalLines++
      continue
    }

    const prefix = rawLine[0]
    if (prefix === '+' || prefix === '-' || prefix === ' ') {
      const content = rawLine.slice(1)
      const clipped = clipLine(content, maxChars)
      if (prefix === '+') {
        currentHunk.lines.push({ type: 'add', oldLine: null, newLine: newCursor, ...clipped })
        newCursor++
      } else if (prefix === '-') {
        currentHunk.lines.push({ type: 'del', oldLine: oldCursor, newLine: null, ...clipped })
        oldCursor++
      } else {
        currentHunk.lines.push({ type: 'context', oldLine: oldCursor, newLine: newCursor, ...clipped })
        oldCursor++
        newCursor++
      }
      totalLines++
    }
  }

  return { path: filePath, binary, totalLines, truncated, hunks }
}

export async function getFileContextLines(
  cwd: string,
  ref: string,
  filePath: string,
  start: number,
  end: number,
  maxChars = MAX_LINE_CHARS,
): Promise<ContextLinesResult> {
  const res = await runGit(['show', '--no-color', `${ref}:${filePath}`], {
    cwd,
    allowFailure: true,
    timeout: SHOW_TIMEOUT,
  })
  if (res.exitCode !== 0) {
    return { lines: [], totalLines: 0, eof: true }
  }
  const allLines = res.stdout.split('\n')
  if (allLines.length > 0 && allLines.at(-1) === '') {
    allLines.pop()
  }
  const safeStart = Math.max(1, start)
  const safeEnd = Math.min(allLines.length, end)
  const lines: ContextLineItem[] = []
  for (let lineNo = safeStart; lineNo <= safeEnd; lineNo++) {
    const raw = allLines[lineNo - 1] ?? ''
    lines.push({ lineNumber: lineNo, ...clipLine(raw, maxChars) })
  }
  return {
    lines,
    totalLines: allLines.length,
    eof: safeEnd >= allLines.length,
  }
}
