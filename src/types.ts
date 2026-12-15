export interface FileChange {
  path: string
  origPath?: string
  index: string
  worktree: string
  kind: string
  staged: boolean
}

export interface RepoStatus {
  branch: string | null
  oid: string | null
  upstream: string | null
  ahead: number
  behind: number
  changes: FileChange[]
}

export interface Project {
  name: string
  projectPath: string
  selected: boolean
  tags: string[]
  languages: string[]
  lang: string
  addedAt?: string
  exists?: boolean
  hasIcon?: boolean
  status?: RepoStatus | null
}

export interface FsRoot {
  label: string
  path: string
  kind: 'drive' | 'home'
}

export interface FsDirEntry {
  name: string
  path: string
  isGit: boolean
}

export interface FsDirsResponse {
  path: string
  parent: string | null
  dirs: FsDirEntry[]
}

export interface ScanProjectsResult {
  scannedPath: string
  added: Project[]
  skippedCount: number
  projects: Project[]
}

export interface BranchInfo {
  current: string | null
  all: string[]
  remotes?: string[]
}

export interface CommitEntry {
  hash: string
  short: string
  author: string
  date: string
  subject: string
  refs: string
}

export interface MergedAuthorDetail {
  name: string
  emails: string[]
}

export interface LogFilterItem {
  key: string
  label: string
  count: number
  title?: string
  emails?: string[]
  ownEmails?: string[]
  latestDate?: string
  latestTs?: number
  mergedFrom?: string[]
  mergedDetails?: MergedAuthorDetail[]
}

export interface AuthorDuplicateMember {
  name: string
  count: number
  latestDate: string
  latestTs: number
}

export interface AuthorDuplicateGroup {
  email: string
  members: AuthorDuplicateMember[]
}

export interface LogFilterSummary {
  total: number
  allToday: boolean
  authors: LogFilterItem[]
  allAuthors: LogFilterItem[]
  topAuthors: string[]
  years: number[]
  quarterCounts: Record<string, number>
  authorAliases: Record<string, string>
  duplicateGroups: AuthorDuplicateGroup[]
}

export interface CommandLogEntry {
  time: string
  command: string
  args?: string[]
  cwd: string
  exitCode: number
  durationMs: number
}

export interface CommandRerunResult {
  command: string
  cwd: string
  exitCode: number
  stdout: string
  stderr: string
  durationMs: number
}

export interface StashEntry {
  ref: string
  message: string
}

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

export interface ContextLinesResult {
  lines: { lineNumber: number; text: string; truncated?: boolean }[]
  totalLines: number
  eof: boolean
}

export interface RemoteWebInfo {
  provider: 'github' | 'gitlab'
  label: 'GitHub' | 'GitLab'
  baseUrl: string
}

export interface ProjectMeta {
  projectPath: string
  platform: string
  remoteWeb: RemoteWebInfo | null
}

export type ConfigScope = 'local' | 'global'

export interface ConfigGroup {
  path: string
  entries: Record<string, string>
}

export interface ConfigGroupsResult {
  platform: string
  local: ConfigGroup
  global: ConfigGroup
}

export interface GitEnvEntry {
  key: string
  value: string
  defaultValue: string
  isSet: boolean
  singleUse?: boolean
  description: string
}

export interface GitEnvResult {
  items: GitEnvEntry[]
}

export interface RepoSize {
  totalBytes: number
  gitBytes: number
  trackedBytes: number
  untrackedBytes: number
  ignoredBytes: number
}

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

export type RepoInProgress = 'MERGE' | 'REBASE' | 'CHERRY-PICK' | 'BISECT' | null

export interface RepoIdentity {
  name: string | null
  email: string | null
  autocrlf: string | null
}

export type GitConfigScope = 'local' | 'worktree' | 'global' | 'system' | null
export type CommitConfigKey = 'commit.gpgsign' | 'commit.signoff'

export interface RepoCommitSetting {
  enabled: boolean
  scope: GitConfigScope
  globalEnabled: boolean | null
}

export interface RepoCommitDefaults {
  gpgSign: RepoCommitSetting
  signOff: RepoCommitSetting
}

export interface RepoStatusExtras {
  inProgress: RepoInProgress
  lastFetchAt: string | null
  identity: RepoIdentity
  commitDefaults: RepoCommitDefaults
  gitVersion: string | null
}

export interface FileLastCommit {
  hash: string
  short: string
  author: string
  date: string
  subject: string
}

export type LineEndingKind = 'LF' | 'CRLF' | 'Mixed'

export interface DiffFileStats {
  fileSize: number | null
  lineCount: number | null
  eol: LineEndingKind | null
}

export interface CommitOptions {
  authorName: string
  authorEmail: string
  authorDate: string
  committerDate: string
  allowEmpty: boolean
  amend: boolean
  noVerify: boolean
}

export type Tab = 'changes' | 'branches' | 'log' | 'commands'
