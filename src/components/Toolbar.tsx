import AssumeUnchanged from './AssumeUnchanged'
import BranchChipPopover from './branch/BranchChipPopover'
import ProjectSelectPopover from './ProjectSelectPopover'
import Tooltip, { type TooltipItem } from './Tooltip'
import type { BranchInfo, Project, RepoStatus } from '../types'
import './Toolbar.css'

interface ToolbarProps {
  projects: Project[]
  project: string
  status: RepoStatus | null
  branches: BranchInfo | null
  hidden: string[]
  busy: boolean
  refreshing: boolean
  theme: 'light' | 'dark'
  onProject: (name: string) => void
  onOpenProjectPicker: () => void
  onSwitchBranch: (name: string) => void
  onCreateBranch: (name: string, from?: string) => void
  onOpenBranchManager: () => void
  onRefresh: () => void
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  onUnhide: (path: string) => void
  onOpenCommandPalette: () => void
  onOpenSettings: () => void
  onToggleTheme: () => void
}

function TerminalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M7.5 9.5 11 12l-3.5 2.5M12.5 14.5h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function FetchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 16.5A4 4 0 0 1 6.2 8.6a5 5 0 0 1 9.7-1.6H16a4 4 0 0 1 1 7.87M12 11v8m0 0-3-3m3 3 3-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PullIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 4v12m0 0-4.5-4.5M12 16l4.5-4.5M5 20h14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PushIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5M5 20h14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export const forceItem: TooltipItem = {
  title: '强制推送（Force）',
  description: (
    <>
      推送时附加 <code>--force-with-lease</code>。为防止误触，<strong>本次推送执行后将自动取消勾选</strong>。
    </>
  ),
  command: 'git push --force-with-lease',
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function Toolbar({
  projects,
  project,
  status,
  branches,
  hidden,
  busy,
  refreshing,
  theme,
  onProject,
  onOpenProjectPicker,
  onSwitchBranch,
  onCreateBranch,
  onOpenBranchManager,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onUnhide,
  onOpenCommandPalette,
  onOpenSettings,
  onToggleTheme,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <Tooltip item={{ title: 'Lyrieek-git' }} side="bottom">
        <div className="brand">
          <img src="/favicon.svg" alt="Lyrieek-git" />
        </div>
      </Tooltip>
      <ProjectSelectPopover projects={projects} project={project} onProject={onProject} />
      <button type="button" onClick={onOpenProjectPicker} disabled={busy} title="选择目录扫描导入或管理项目">
        选择项目…
      </button>
      <BranchChipPopover
        status={status}
        branches={branches}
        busy={busy}
        onSwitchBranch={onSwitchBranch}
        onCreateBranch={onCreateBranch}
        onOpenBranchManager={onOpenBranchManager}
      />
      <Tooltip item={{ title: '刷新' }} side="bottom">
        <button
          type="button"
          className={refreshing ? 'refresh-btn spinning' : 'refresh-btn'}
          onClick={onRefresh}
          disabled={busy || refreshing || !project}
          aria-label="刷新"
        >
          <RefreshIcon />
        </button>
      </Tooltip>
      <div className="spacer" />
      <AssumeUnchanged paths={hidden} busy={busy} onUnhide={onUnhide} />
      <button type="button" className="toolbar-remote-btn toolbar-fetch-btn" onClick={onFetch} disabled={busy || !project}>
        <FetchIcon />
        <span>抓取</span>
      </button>
      <button type="button" className="toolbar-remote-btn" onClick={onPull} disabled={busy || !project}>
        <PullIcon />
        <span>拉取</span>
      </button>
      <button type="button" className="toolbar-remote-btn" onClick={onPush} disabled={busy || !project}>
        <PushIcon />
        <span>推送</span>
      </button>
      <Tooltip item={{ title: '命令面板', description: '搜索 Git 命令与 API (Ctrl+Shift+P)' }} side="bottom">
        <button type="button" className="theme-toggle" onClick={onOpenCommandPalette} aria-label="命令面板">
          <TerminalIcon />
        </button>
      </Tooltip>
      <Tooltip item={{ title: '参数设置' }} side="bottom">
        <button type="button" className="theme-toggle" onClick={onOpenSettings} disabled={!project} aria-label="参数设置" title="参数设置">
          <SettingsIcon />
        </button>
      </Tooltip>
      <button
        type="button"
        className="theme-toggle"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
        title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
      >
        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
      </button>
    </header>
  )
}
