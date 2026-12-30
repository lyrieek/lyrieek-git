import type {
  BatchDeleteBranchesResponse,
  BranchActionResult,
  BranchCompareResult,
  BranchInfo,
  BranchMergeCheckResult,
  BranchOverlapDetail,
  BranchOverviewResult,
  CommandLogEntry,
  CommandRerunResult,
  CommitConfigKey,
  CommitDiffSignals,
  CommitEntry,
  CommitFileDiffResult,
  CommitSummaryResult,
  ConfigGroupsResult,
  ConfigScope,
  ContextLinesResult,
  DiffFileStats,
  FileLastCommit,
  FsDirsResponse,
  FsRoot,
  GitEnvResult,
  GitmojiFrequencyStats,
  GpgCheckResult,
  GpgKeysResult,
  LogFilterSummary,
  LineEndingKind,
  Project,
  ProjectMeta,
  RepoSize,
  RepoStats,
  RepoStatus,
  RepoStatusExtras,
  RemoteUpdateCheckResult,
  ScanProjectsResult,
  SshAgentStatus,
  SshGithubTestResult,
  SshKeyConfig,
  SshTestResult,
  StashEntry,
  UiSettingsPatch,
  UiSettingsResult,
} from './types'

interface ApiOk<T> {
  ok: true
  data: T
}

interface ApiError {
  ok: false
  error: { message: string }
}

export class ApiHttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiHttpError'
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  const payload = (await response.json()) as ApiOk<T> | ApiError
  if (!response.ok || payload.ok === false) {
    const message = payload.ok ? `HTTP ${response.status}` : payload.error.message
    throw new ApiHttpError(response.status, message)
  }
  return payload.data
}

function query(params: Record<string, string>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value)
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function fetchProjects(): Promise<Project[]> {
  return request<Project[]>('/project/list')
}

export function selectProject(project: string): Promise<Project> {
  return request<Project>('/project/select', { method: 'POST', body: JSON.stringify({ project }) })
}

export function updateProject(name: string, patch: { tags?: string[]; languages?: string[]; lang?: string }): Promise<Project> {
  return request<Project>('/project', { method: 'PATCH', body: JSON.stringify({ name, ...patch }) })
}

export function removeProject(name: string): Promise<{ removed: string; selected: string | null }> {
  return request<{ removed: string; selected: string | null }>('/project', { method: 'DELETE', body: JSON.stringify({ name }) })
}

export function fetchFsRoots(): Promise<FsRoot[]> {
  return request<FsRoot[]>('/project/fs/roots')
}

export function fetchFsDirs(dirPath?: string): Promise<FsDirsResponse> {
  return request<FsDirsResponse>(`/project/fs/dirs${query(dirPath ? { path: dirPath } : {})}`)
}

export function scanProjects(dirPath: string, maxDepth = 4): Promise<ScanProjectsResult> {
  return request<ScanProjectsResult>('/project/scan', { method: 'POST', body: JSON.stringify({ path: dirPath, maxDepth }) })
}

export function fetchStatus(project: string): Promise<RepoStatus> {
  return request<RepoStatus>(`/status${query({ project })}`)
}

export function fetchBranches(project: string): Promise<BranchInfo> {
  return request<BranchInfo>(`/branch${query({ project })}`)
}

export interface FetchLogOptions {
  size?: number
  skip?: number
  since?: string
  until?: string
  authors?: string[]
  topAuthors?: string[]
  gitmojis?: string[]
}

export function fetchLog(project: string, sizeOrOptions: number | FetchLogOptions = 40): Promise<CommitEntry[]> {
  const opts = typeof sizeOrOptions === 'number' ? { size: sizeOrOptions } : sizeOrOptions
  const params: Record<string, string> = {
    project,
    size: String(opts.size ?? 40),
  }
  if (opts.skip) params.skip = String(opts.skip)
  if (opts.since) params.since = opts.since
  if (opts.until) params.until = opts.until
  if (opts.authors && opts.authors.length > 0) params.authors = JSON.stringify(opts.authors)
  if (opts.topAuthors && opts.topAuthors.length > 0) params.topAuthors = JSON.stringify(opts.topAuthors)
  if (opts.gitmojis && opts.gitmojis.length > 0) params.gitmojis = JSON.stringify(opts.gitmojis)
  return request<CommitEntry[]>(`/log${query(params)}`)
}

export function fetchLogFilters(project: string): Promise<LogFilterSummary> {
  return request<LogFilterSummary>(`/log/filters${query({ project })}`)
}

export function fetchGitmojiStats(project: string): Promise<GitmojiFrequencyStats> {
  return request<GitmojiFrequencyStats>(`/log/gitmoji-stats${query({ project })}`)
}

export function saveAuthorAliases(project: string, aliases: Record<string, string>): Promise<{ authorAliases: Record<string, string> }> {
  return request<{ authorAliases: Record<string, string> }>('/log/author-aliases', {
    method: 'PUT',
    body: JSON.stringify({ project, aliases }),
  })
}

export function fetchCommitSummary(project: string, ref: string): Promise<CommitSummaryResult> {
  return request<CommitSummaryResult>(`/commit/summary${query({ project, ref })}`)
}

export function fetchCommitFileDiff(project: string, ref: string, path: string, origPath?: string): Promise<CommitFileDiffResult> {
  return request<CommitFileDiffResult>(`/commit/file-diff${query({ project, ref, path, origPath: origPath ?? '' })}`)
}

export function fetchCommitFileLines(
  project: string,
  ref: string,
  path: string,
  start: number,
  end: number,
  maxChars?: number,
): Promise<ContextLinesResult> {
  return request<ContextLinesResult>(
    `/commit/file-lines${query({ project, ref, path, start: String(start), end: String(end), maxChars: maxChars ? String(maxChars) : '' })}`,
  )
}

export function fetchCommitFileStats(project: string, ref: string, path: string): Promise<DiffFileStats> {
  return request<DiffFileStats>(`/commit/file-stats${query({ project, ref, path })}`)
}

export function fetchWorkingFileLines(project: string, path: string, start: number, end: number, maxChars?: number): Promise<ContextLinesResult> {
  return request<ContextLinesResult>(
    `/diff/file-lines${query({ project, path, start: String(start), end: String(end), maxChars: maxChars ? String(maxChars) : '' })}`,
  )
}

export function fetchProjectMeta(project: string): Promise<ProjectMeta> {
  return request<ProjectMeta>(`/project/meta${query({ project })}`)
}

export function fetchRepoSize(project: string): Promise<RepoSize> {
  return request<RepoSize>(`/project/size${query({ project })}`)
}

export function fetchRepoStats(project: string, trackedOnly = true): Promise<RepoStats> {
  return request<RepoStats>(`/project/stats${query(trackedOnly ? { project } : { project, trackedOnly: 'false' })}`)
}

export function fetchRepoExtras(project: string): Promise<RepoStatusExtras> {
  return request<RepoStatusExtras>(`/project/extras${query({ project })}`)
}

export function promoteCommitConfigToGlobal(project: string, key: CommitConfigKey): Promise<RepoStatusExtras> {
  return request<RepoStatusExtras>('/project/config/promote-global', {
    method: 'POST',
    body: JSON.stringify({ project, key }),
  })
}

export function fetchFileLastCommit(project: string, path: string): Promise<FileLastCommit | null> {
  return request<FileLastCommit | null>(`/diff/file-commit${query({ project, path })}`)
}

export function openInExplorer(project: string, filePath: string): Promise<{ path: string }> {
  return request<{ path: string }>(`/project/explorer${query({ project, path: filePath, select: '1' })}`)
}

export function fetchDiff(
  project: string,
  file: string,
  staged: boolean,
): Promise<{ diff: string; fileSize: number | null; lineCount: number | null; eol: LineEndingKind | null }> {
  return request<{ diff: string; fileSize: number | null; lineCount: number | null; eol: LineEndingKind | null }>('/diff', {
    method: 'POST',
    body: JSON.stringify({ project, file, staged }),
  })
}

export function fetchFile(
  project: string,
  path: string,
): Promise<{ content: string; fileSize: number | null; lineCount: number | null; eol: LineEndingKind | null }> {
  return request<{ content: string; fileSize: number | null; lineCount: number | null; eol: LineEndingKind | null }>(
    `/file${query({ project, path })}`,
  )
}

export function deleteFile(project: string, path: string, kind?: string): Promise<{ path: string }> {
  return request<{ path: string }>('/file/delete', { method: 'POST', body: JSON.stringify({ project, path, kind }) })
}

export function stagePaths(project: string, paths: string[]): Promise<unknown> {
  return request<unknown>('/stage/add', { method: 'POST', body: JSON.stringify({ project, paths }) })
}

export function unstagePaths(project: string, paths: string[]): Promise<unknown> {
  return request<unknown>('/stage/unstage', { method: 'POST', body: JSON.stringify({ project, paths }) })
}

export function discardPaths(project: string, paths: string[]): Promise<{ paths: string[] }> {
  return request<{ paths: string[] }>('/stage/discard', { method: 'POST', body: JSON.stringify({ project, paths }) })
}

export function undoStage(project: string): Promise<unknown> {
  return request<unknown>('/stage/undo', { method: 'POST', body: JSON.stringify({ project }) })
}

export type BranchAction =
  | 'switch'
  | 'create'
  | 'rename'
  | 'delete'
  | 'detach'
  | 'merge'
  | 'rebase'
  | 'set-upstream'
  | 'unset-upstream'
  | 'delete-remote'
  | 'sync-remote'
  | 'pull-remote-local'
  | 'set-description'

export function branchAction(project: string, action: BranchAction, payload: Record<string, string | boolean>): Promise<BranchActionResult> {
  return request<BranchActionResult>('/branch', { method: 'POST', body: JSON.stringify({ project, action, ...payload }) })
}

export function compareBranches(project: string, base: string, head: string): Promise<BranchCompareResult> {
  return request<BranchCompareResult>(`/branch/compare${query({ project, base, head })}`)
}

export function fetchBranchOverview(project: string, base?: string): Promise<BranchOverviewResult> {
  return request<BranchOverviewResult>(`/branch/overview${query(base ? { project, base } : { project })}`)
}

export function fetchBranchOverlap(project: string, branchA: string, branchB: string, since: string, until: string): Promise<BranchOverlapDetail> {
  return request<BranchOverlapDetail>(`/branch/overlap${query({ project, branchA, branchB, since, until })}`)
}

export function checkBranchMerge(project: string, branchA: string, branchB: string): Promise<BranchMergeCheckResult> {
  return request<BranchMergeCheckResult>(`/branch/merge-check${query({ project, branchA, branchB })}`)
}

export function batchDeleteBranches(
  project: string,
  names: string[],
  options: { force?: boolean; deleteRemote?: boolean } = {},
): Promise<BatchDeleteBranchesResponse> {
  return request<BatchDeleteBranchesResponse>('/branch/batch-delete', {
    method: 'POST',
    body: JSON.stringify({
      project,
      names,
      force: Boolean(options.force),
      deleteRemote: Boolean(options.deleteRemote),
    }),
  })
}

export function checkRemoteBranchUpdates(project: string, refs?: string[]): Promise<RemoteUpdateCheckResult> {
  return request<RemoteUpdateCheckResult>('/branch/check-remote-updates', {
    method: 'POST',
    body: JSON.stringify(refs && refs.length > 0 ? { project, refs } : { project }),
  })
}

export interface CommitPayloadOptions {
  authorName?: string
  authorEmail?: string
  authorDate?: string
  committerDate?: string
  allowEmpty?: boolean
  amend?: boolean
  noVerify?: boolean
}

export interface CherryPickPayload {
  ref?: string
  noCommit?: boolean
  recordOrigin?: boolean
  mainline?: number
  abort?: boolean
  continue?: boolean
  skip?: boolean
}

export interface CherryPickResult {
  action: 'apply' | 'abort' | 'continue' | 'skip'
  ref?: string
  stdout: string
  stderr: string
}

export function cherryPickCommit(project: string, payload: CherryPickPayload): Promise<CherryPickResult> {
  return request<CherryPickResult>('/commit/cherry-pick', {
    method: 'POST',
    body: JSON.stringify({ project, ...payload }),
  })
}

export function commitChanges(
  project: string,
  message: string,
  signOff: boolean,
  gpg: boolean,
  options: CommitPayloadOptions = {},
): Promise<unknown> {
  const body: Record<string, unknown> = { project, message, signOff, gpg }
  if (options.authorName?.trim()) body.authorName = options.authorName.trim()
  if (options.authorEmail?.trim()) body.authorEmail = options.authorEmail.trim()
  if (options.authorDate?.trim()) body.authorDate = options.authorDate.trim()
  if (options.committerDate?.trim()) body.committerDate = options.committerDate.trim()
  if (options.allowEmpty) body.allowEmpty = true
  if (options.amend) body.amend = true
  if (options.noVerify) body.noVerify = true
  return request<unknown>('/commit', { method: 'POST', body: JSON.stringify(body) })
}

export type RemoteAction = 'fetch' | 'pull' | 'push'

export interface RemoteActionResult {
  stdout: string
  stderr: string
}

export interface RemoteInfo {
  name: string
  fetchUrl: string
  pushUrl: string
}

export function fetchRemotes(project: string): Promise<RemoteInfo[]> {
  return request<RemoteInfo[]>(`/remote${query({ project })}`)
}

export function addRemote(project: string, url: string, name = 'origin'): Promise<RemoteInfo[]> {
  return request<RemoteInfo[]>('/remote/add', { method: 'POST', body: JSON.stringify({ project, name, url }) })
}

export function updateRemote(project: string, name: string, url: string, newName?: string): Promise<RemoteInfo[]> {
  return request<RemoteInfo[]>('/remote', { method: 'PATCH', body: JSON.stringify({ project, name, newName, url }) })
}

export function removeRemote(project: string, name: string): Promise<RemoteInfo[]> {
  return request<RemoteInfo[]>('/remote', { method: 'DELETE', body: JSON.stringify({ project, name }) })
}

export function remoteAction(project: string, action: RemoteAction, options: Record<string, boolean | string> = {}): Promise<RemoteActionResult> {
  return request<RemoteActionResult>(`/remote/${action}`, { method: 'POST', body: JSON.stringify({ project, ...options }) })
}

export function fetchGraph(project: string): Promise<{ graph: string }> {
  return request<{ graph: string }>(`/graph${query({ project })}`)
}

export function fetchShow(project: string, ref: string, filePath?: string): Promise<{ ref: string; path: string | null; content: string }> {
  const params: Record<string, string> = { project, ref }
  if (filePath) params.path = filePath
  return request<{ ref: string; path: string | null; content: string }>(`/show${query(params)}`)
}

export function resetTo(project: string, mode: 'soft' | 'mixed' | 'hard', ref: string, force = false): Promise<unknown> {
  return request<unknown>('/reset', { method: 'POST', body: JSON.stringify({ project, mode, ref, force }) })
}

export function fetchCommandLog(limit = 200): Promise<CommandLogEntry[]> {
  return request<CommandLogEntry[]>(`/command-log${query({ limit: String(limit) })}`)
}

export function rerunCommand(entry: Pick<CommandLogEntry, 'command' | 'cwd' | 'args'>): Promise<CommandRerunResult> {
  return request<CommandRerunResult>('/command-log/rerun', {
    method: 'POST',
    body: JSON.stringify({
      command: entry.command,
      cwd: entry.cwd,
      ...(entry.args && entry.args.length > 0 ? { args: entry.args } : {}),
    }),
  })
}

export function fetchHidden(project: string): Promise<string[]> {
  return request<string[]>(`/stage/hidden${query({ project })}`)
}

export function hidePath(project: string, path: string): Promise<unknown> {
  return request<unknown>('/stage/hide', { method: 'POST', body: JSON.stringify({ project, path }) })
}

export function unhidePath(project: string, path: string): Promise<unknown> {
  return request<unknown>('/stage/unhide', { method: 'POST', body: JSON.stringify({ project, path }) })
}

export type StashAction = 'push' | 'apply' | 'pop' | 'drop'

export function stashAction(project: string, action: StashAction, payload: Record<string, string> = {}): Promise<unknown> {
  return request<unknown>('/stash', { method: 'POST', body: JSON.stringify({ project, action, ...payload }) })
}

export function fetchStashes(project: string): Promise<StashEntry[]> {
  return request<StashEntry[]>(`/stash${query({ project })}`)
}

export function fetchConfigGroups(project: string): Promise<ConfigGroupsResult> {
  return request<ConfigGroupsResult>(`/config/groups${query({ project })}`)
}

export function openConfigInExplorer(project: string, scope: ConfigScope): Promise<{ path: string }> {
  return request<{ path: string }>(`/config/explorer${query({ project, scope })}`)
}

export function setGitConfig(project: string, scope: ConfigScope, key: string, value: string): Promise<unknown> {
  return request<unknown>('/config/set', { method: 'POST', body: JSON.stringify({ project, scope, key, value }) })
}

export function unsetGitConfig(project: string, scope: ConfigScope, key: string): Promise<unknown> {
  return request<unknown>('/config/unset', { method: 'POST', body: JSON.stringify({ project, scope, key }) })
}

export function fetchGitEnv(project: string): Promise<GitEnvResult> {
  return request<GitEnvResult>(`/config/env${query({ project })}`)
}

export function setGitEnv(key: string, value: string): Promise<unknown> {
  return request<unknown>('/config/env/set', { method: 'POST', body: JSON.stringify({ key, value }) })
}

export function unsetGitEnv(key: string): Promise<unknown> {
  return request<unknown>('/config/env/unset', { method: 'POST', body: JSON.stringify({ key }) })
}

export function fetchUiSettings(): Promise<UiSettingsResult> {
  return request<UiSettingsResult>('/settings/ui')
}

export function updateUiSettings(patch: UiSettingsPatch): Promise<UiSettingsResult> {
  return request<UiSettingsResult>('/settings/ui', { method: 'POST', body: JSON.stringify(patch) })
}

export function openUiSettingsInExplorer(): Promise<{ path: string }> {
  return request<{ path: string }>('/settings/ui/explorer')
}

export function fetchCommitDiffSignals(project: string): Promise<CommitDiffSignals> {
  return request<CommitDiffSignals>(`/commit/staged-signals${query({ project })}`)
}

export function checkGpgAvailability(project: string): Promise<GpgCheckResult> {
  return request<GpgCheckResult>(`/gpg/check${query({ project })}`)
}

export function fetchGpgKeys(project: string): Promise<GpgKeysResult> {
  return request<GpgKeysResult>(`/gpg/keys${query({ project })}`)
}

export function fetchSshAgent(): Promise<SshAgentStatus> {
  return request<SshAgentStatus>('/ssh/agent')
}

export function testSshAgent(): Promise<SshTestResult> {
  return request<SshTestResult>('/ssh/test', { method: 'POST', body: '{}' })
}

export function testGithubSsh(): Promise<SshGithubTestResult> {
  return request<SshGithubTestResult>('/ssh/test-github', { method: 'POST', body: '{}' })
}

export function fetchSshKey(): Promise<SshKeyConfig> {
  return request<SshKeyConfig>('/ssh/key')
}

export function saveSshKey(path: string | null): Promise<{ path: string | null }> {
  return request<{ path: string | null }>('/ssh/key', {
    method: 'POST',
    body: JSON.stringify({ path }),
  })
}
