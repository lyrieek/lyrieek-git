import { runGit } from './git.js'

export interface CommitDiffSignals {
  scope: 'staged' | 'worktree' | 'none'
  addedLines: number
  removedLines: number
  logAddedLines: number
  logRemovedLines: number
  errorHandlingLines: number
  todoLines: number
  a11yLines: number
  animationLines: number
  concurrencyLines: number
  testAssertLines: number
  commentAddedLines: number
  depsAdded: number
  depsRemoved: number
  securityLines: number
  validationLines: number
  truncated: boolean
}

const MAX_DIFF_BYTES = 200 * 1024
const MAX_SCAN_LINES = 1500

const LOG_PATTERN = /\blog\b|console\.(?:log|info|debug|warn|error)|logger\.|println!|fmt\.Print|logging\./iu
const ERROR_PATTERN = /\btry\s*\{|\bcatch\s*\(|\bthrow\s+new\b|\.catch\s*\(|\bexcept\b/iu
const TODO_PATTERN = /\b(?:TODO|FIXME|HACK|XXX)\b/u
const A11Y_PATTERN = /\baria-[a-z-]+=|\brole=|\btabIndex=/iu
const ANIMATION_PATTERN = /@keyframes\b|\btransition\s*:|\banimation\s*:/iu
const CONCURRENCY_PATTERN = /\b(?:Worker|Mutex|Semaphore|Promise\.all|Promise\.race|Atomics|SharedArrayBuffer|pthread)\b/u
const TEST_ASSERT_PATTERN = /\b(?:describe|it|test|expect|assert)\s*[.(]/u
const COMMENT_PATTERN = /^\s*(?:\/\/|\/\*|\*|#(?!include|define|if|else|endif|pragma))/u
const SECURITY_PATTERN = /\b(?:password|secret|token|csrf|xss|sanitize|escapeHtml|crypto|bcrypt|jwt|oauth)\b/iu
const VALIDATION_PATTERN = /\b(?:schema|validate|validator|zod|ajv|joi|yup|additionalProperties)\b/iu
const DEP_FILE_PATTERN = /(?:^|\/)(?:package\.json|Cargo\.toml|pyproject\.toml|go\.mod|requirements\.txt)$/iu
const JSON_DEP_LINE_PATTERN = /^\s*"[@a-z0-9_./-]+"\s*:\s*"[\^~><=0-9*][^"]*"/iu

function emptySignals(scope: CommitDiffSignals['scope']): CommitDiffSignals {
  return {
    scope,
    addedLines: 0,
    removedLines: 0,
    logAddedLines: 0,
    logRemovedLines: 0,
    errorHandlingLines: 0,
    todoLines: 0,
    a11yLines: 0,
    animationLines: 0,
    concurrencyLines: 0,
    testAssertLines: 0,
    commentAddedLines: 0,
    depsAdded: 0,
    depsRemoved: 0,
    securityLines: 0,
    validationLines: 0,
    truncated: false,
  }
}

function recordLineSignals(signals: CommitDiffSignals, content: string, isAdd: boolean, currentFile: string, inPackageJsonDeps: boolean): void {
  if (isAdd) signals.addedLines++
  else signals.removedLines++

  if (LOG_PATTERN.test(content)) {
    if (isAdd) signals.logAddedLines++
    else signals.logRemovedLines++
  }
  if (ERROR_PATTERN.test(content)) signals.errorHandlingLines++
  if (isAdd && TODO_PATTERN.test(content)) signals.todoLines++
  if (A11Y_PATTERN.test(content)) signals.a11yLines++
  if (ANIMATION_PATTERN.test(content)) signals.animationLines++
  if (CONCURRENCY_PATTERN.test(content)) signals.concurrencyLines++
  if (TEST_ASSERT_PATTERN.test(content)) signals.testAssertLines++
  if (isAdd && COMMENT_PATTERN.test(content)) signals.commentAddedLines++
  if (SECURITY_PATTERN.test(content)) signals.securityLines++
  if (VALIDATION_PATTERN.test(content)) signals.validationLines++

  if (DEP_FILE_PATTERN.test(currentFile) && (!inPackageJsonDeps || JSON_DEP_LINE_PATTERN.test(content))) {
    if (isAdd) signals.depsAdded++
    else signals.depsRemoved++
  }
}

function scanDiffText(diffText: string, scope: CommitDiffSignals['scope']): CommitDiffSignals {
  const signals = emptySignals(scope)
  let currentFile = ''
  let scanned = 0
  let truncated = diffText.length >= MAX_DIFF_BYTES
  let inPackageJsonDeps = false

  for (const rawLine of diffText.split('\n')) {
    if (rawLine.startsWith('diff --git ')) {
      const match = / b\/(?<file>.+)$/u.exec(rawLine)
      currentFile = match?.groups?.file ?? ''
      inPackageJsonDeps = false
      continue
    }
    if (rawLine.startsWith('@@ ')) {
      inPackageJsonDeps = currentFile.endsWith('package.json')
      continue
    }
    if (rawLine.startsWith('+++ ') || rawLine.startsWith('--- ')) continue

    const isAdd = rawLine.startsWith('+')
    const isDel = rawLine.startsWith('-')
    if (!isAdd && !isDel) continue

    scanned++
    if (scanned > MAX_SCAN_LINES) {
      truncated = true
      break
    }

    const content = rawLine.slice(1)
    if (!content.trim()) continue

    recordLineSignals(signals, content, isAdd, currentFile, inPackageJsonDeps)
  }

  signals.truncated = truncated
  return signals
}

export async function readCommitDiffSignals(cwd: string): Promise<CommitDiffSignals> {
  const staged = await runGit(['diff', '--cached', '--unified=0', '--no-color'], { cwd, allowFailure: true, timeout: 8000 })
  if (staged.exitCode === 0 && staged.stdout.trim()) {
    const sliced = staged.stdout.length > MAX_DIFF_BYTES ? staged.stdout.slice(0, MAX_DIFF_BYTES) : staged.stdout
    return scanDiffText(sliced, 'staged')
  }

  const worktree = await runGit(['diff', '--unified=0', '--no-color'], { cwd, allowFailure: true, timeout: 8000 })
  if (worktree.exitCode === 0 && worktree.stdout.trim()) {
    const sliced = worktree.stdout.length > MAX_DIFF_BYTES ? worktree.stdout.slice(0, MAX_DIFF_BYTES) : worktree.stdout
    return scanDiffText(sliced, 'worktree')
  }

  return emptySignals('none')
}
