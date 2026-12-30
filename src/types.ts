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

export interface BranchDetail {
  name: string
  current: boolean
  upstream: string | null
  upstreamGone: boolean
  ahead: number
  behind: number
  commitShort: string
  commitDate: string
  commitSubject: string
  isMerged: boolean
}

export interface BranchInfo {
  current: string | null
  all: string[]
  remotes?: string[]
  details?: BranchDetail[]
}

export interface BranchCompareCommit {
  hash: string
  short: string
  author: string
  date: string
  subject: string
}

export interface BranchCompareFile {
  status: string
  path: string
  origPath?: string
}

export interface BranchCompareResult {
  base: string
  head: string
  ahead: number
  behind: number
  commits: BranchCompareCommit[]
  files: BranchCompareFile[]
}

export interface BranchCommitRef {
  hash: string
  short: string
  author: string
  date: string
  subject: string
}

export interface BranchAuthorStat {
  name: string
  count: number
}

export interface BranchOverviewItem {
  name: string
  current: boolean
  isDefault: boolean
  upstream: string | null
  upstreamGone: boolean
  ahead: number
  behind: number
  isMerged: boolean
  description: string
  commitCount: number
  estimatedBytes: number | null
  estimatedShared: boolean
  firstCommit: BranchCommitRef
  lastCommit: BranchCommitRef
  authors: BranchAuthorStat[]
  startTs: number
  endTs: number
  spanMs: number
}

export interface BranchOverlapPair {
  branchA: string
  branchB: string
  overlapStart: string
  overlapEnd: string
  durationMs: number
  isDefaultPair: boolean
}

export interface RemoteBranchDetail {
  ref: string
  remote: string
  branch: string
  hash: string
  short: string
  author: string
  date: string
  subject: string
  ts: number
}

export interface BranchOverviewResult {
  defaultBranch: string | null
  current: string | null
  remotes: string[]
  remoteDetails: RemoteBranchDetail[]
  gitBytes: number
  timelineMin: number
  timelineMax: number
  branches: BranchOverviewItem[]
  overlaps: BranchOverlapPair[]
}

export interface RemoteUpdateCheckItem {
  ref: string
  localHash: string
  remoteHash: string | null
  hasUpdate: boolean
  deleted: boolean
  error?: string
}

export interface RemoteUpdateCheckResult {
  checkedAt: string
  results: RemoteUpdateCheckItem[]
}

export interface OverlapCommitItem extends BranchCommitRef {
  side: 'A' | 'B' | 'both'
  filesChanged: number
  insertions: number
  deletions: number
}

export interface OverlapFileItem {
  path: string
  insertions: number
  deletions: number
  commits: number
  sides: ('A' | 'B')[]
}

export interface BranchOverlapDetail {
  branchA: string
  branchB: string
  since: string
  until: string
  durationMs: number
  totalCommits: number
  branchACommits: number
  branchBCommits: number
  bothCommits: number
  totalFiles: number
  totalInsertions: number
  totalDeletions: number
  branchAStats: { commits: number; insertions: number; deletions: number }
  branchBStats: { commits: number; insertions: number; deletions: number }
  commits: OverlapCommitItem[]
  files: OverlapFileItem[]
}

export interface BranchMergeCheckResult {
  branchA: string
  branchB: string
  supported: boolean
  canMerge: boolean
  conflicts: string[]
  message?: string
}

export interface BatchDeleteBranchResultItem {
  name: string
  localDeleted: boolean
  localError?: string
  remoteRef?: string
  remoteDeleted?: boolean
  remoteError?: string
}

export interface BranchSpaceReport {
  gitBytesBefore: number
  gitBytesAfter: number
  freedBytes: number
}

export interface BranchActionResult extends Partial<BranchSpaceReport> {
  action: string
}

export interface BatchDeleteBranchesResponse extends BranchSpaceReport {
  results: BatchDeleteBranchResultItem[]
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

export interface GitmojiCountItem {
  code: string
  count: number
}

export interface GitmojiFrequencyStats {
  scanned: number
  limit: number
  top: GitmojiCountItem[]
  items: GitmojiCountItem[]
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
  gitmojis?: GitmojiFrequencyStats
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

export type GitmojiFormat = 'code' | 'emoji'
export type GitmojiInsertPosition = 'start' | 'cursor'
export type GitmojiTooltipMode = 'tooltip' | 'title'

export interface GitmojiSettings {
  format: GitmojiFormat
  insertPosition: GitmojiInsertPosition
  autoPrefix: boolean
  tooltipMode: GitmojiTooltipMode
  statsScanLimit: number
  topCount: number
}

export interface HistoryFilterSettings {
  topAuthorCount: number
  pageSize: number
  gitmojiGridCols: number
}

export interface CommitTemplate {
  id: string
  name: string
  content: string
}

export interface UiSettings {
  gitmoji: GitmojiSettings
  historyFilter: HistoryFilterSettings
  commitTemplates: CommitTemplate[]
}

export interface UiSettingsPatch {
  gitmoji?: Partial<GitmojiSettings>
  historyFilter?: Partial<HistoryFilterSettings>
  commitTemplates?: CommitTemplate[]
}

export interface UiSettingsResult {
  path: string
  platform: string
  settings: UiSettings
}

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

export interface GpgCheckResult {
  usable: boolean
  reason?: 'no-binary' | 'no-secret-key' | 'signing-key-missing'
  format: string
  signingKey: string | null
  secretKeyCount: number
  message?: string
}

export interface GpgKey {
  keyid: string
  fingerprint: string
  uid: string
  algorithm: string
  length: number | null
  created: number | null
  expires: number | null
}

export interface GpgKeysResult {
  available: boolean
  keys: GpgKey[]
  message?: string
  signingKey: string | null
}

export interface SshKey {
  bits: number | null
  fingerprint: string
  comment: string
  type: string
}

export interface SshAgentState {
  sock: string
  pid?: string
}

export interface SshAgentStatus {
  started: boolean
  agent: SshAgentState | null
  keyPath: string | null
  added: boolean
  addMessage?: string
  loaded: boolean
  keys: SshKey[]
  message: string
}

export interface SshTestResult {
  loaded: boolean
  keys: SshKey[]
  message: string
}

export interface SshGithubTestResult {
  connected: boolean
  host: string
  exitCode: number
  username: string | null
  message: string
}

export interface SshKeyConfig {
  path: string | null
  exists: boolean
  keyDir: string
  availableKeys: string[]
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
