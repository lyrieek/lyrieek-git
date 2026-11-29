import AssumeUnchanged from './AssumeUnchanged'
import BranchChipPopover from './BranchChipPopover'
import type { BranchInfo, Project, RepoStatus } from '../types'

interface ToolbarProps {
  projects: Project[]
  project: string
  status: RepoStatus | null
  branches: BranchInfo | null
  hidden: string[]
  busy: boolean
  theme: 'light' | 'dark'
  onProject: (name: string) => void
  onOpenProjectPicker: () => void
  onSwitchBranch: (name: string) => void
  onRefresh: () => void
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  onUnhide: (path: string) => void
  onToggleTheme: () => void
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

export default function Toolbar({
  projects,
  project,
  status,
  branches,
  hidden,
  busy,
  theme,
  onProject,
  onOpenProjectPicker,
  onSwitchBranch,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onUnhide,
  onToggleTheme,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <div className="brand">lyrieek-git</div>
      <label className="field">
        <span>项目</span>
        <select value={project} onChange={(event) => onProject(event.target.value)}>
          {projects.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" onClick={onOpenProjectPicker} disabled={busy} title="选择目录扫描导入或管理项目">
        选择项目…
      </button>
      <BranchChipPopover status={status} branches={branches} busy={busy} onSwitchBranch={onSwitchBranch} />
      {status ? (
        <span className="chip muted">
          ↑{status.ahead} ↓{status.behind}
        </span>
      ) : null}
      <div className="spacer" />
      <AssumeUnchanged paths={hidden} busy={busy} onUnhide={onUnhide} />
      <button type="button" onClick={onFetch} disabled={busy || !project}>
        抓取
      </button>
      <button type="button" onClick={onPull} disabled={busy || !project}>
        拉取
      </button>
      <button type="button" onClick={onPush} disabled={busy || !project}>
        推送
      </button>
      <button type="button" onClick={onRefresh} disabled={busy}>
        {busy ? '刷新中…' : '刷新'}
      </button>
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
