import BranchPanel from './BranchPanel'
import ChangesPanel from './ChangesPanel'
import CommandLogPanel from './CommandLogPanel'
import CommitBox from './CommitBox'
import LogPanel from './LogPanel'
import ResetBox from './ResetBox'
import StashPanel from './StashPanel'
import type { BranchInfo, CommandLogEntry, CommitEntry, FileChange, RepoStatus, StashEntry, Tab } from '../types'

interface SidebarProps {
  tab: Tab
  status: RepoStatus | null
  branches: BranchInfo | null
  log: CommitEntry[]
  commands: CommandLogEntry[]
  stashes: StashEntry[]
  selectedPath: string
  selectedCommitHash: string
  busy: boolean
  message: string
  signOff: boolean
  gpg: boolean
  force: boolean
  onTab: (tab: Tab) => void
  onSelect: (change: FileChange) => void
  onSelectCommit: (entry: CommitEntry) => void
  onToggle: (change: FileChange) => void
  onUndo: () => void
  onHide: (path: string) => void
  onSwitch: (name: string) => void
  onCreate: (name: string) => void
  onDelete: (name: string) => void
  onChangeMessage: (value: string) => void
  onSignOff: (value: boolean) => void
  onGpg: (value: boolean) => void
  onForce: (value: boolean) => void
  onCommit: () => void
  onStashPush: (message: string) => void
  onStashApply: (ref: string) => void
  onStashPop: (ref: string) => void
  onStashDrop: (ref: string) => void
  onReset: (mode: 'soft' | 'mixed' | 'hard', ref: string, force: boolean) => void
}

export default function Sidebar(props: SidebarProps) {
  const { tab, status, branches, log, commands, stashes, selectedPath, selectedCommitHash, busy, message, signOff, gpg, force } = props

  return (
    <aside className="sidebar">
      <nav className="tabs">
        <button type="button" className={tab === 'changes' ? 'tab active' : 'tab'} onClick={() => props.onTab('changes')}>
          改动
        </button>
        <button type="button" className={tab === 'branches' ? 'tab active' : 'tab'} onClick={() => props.onTab('branches')}>
          分支
        </button>
        <button type="button" className={tab === 'log' ? 'tab active' : 'tab'} onClick={() => props.onTab('log')}>
          历史
        </button>
        <button type="button" className={tab === 'commands' ? 'tab active' : 'tab'} onClick={() => props.onTab('commands')}>
          命令
        </button>
      </nav>

      <div className="panel-scroll">
        {tab === 'changes' ? (
          <ChangesPanel
            status={status}
            selectedPath={selectedPath}
            busy={busy}
            onSelect={props.onSelect}
            onToggle={props.onToggle}
            onUndo={props.onUndo}
            onHide={props.onHide}
          />
        ) : null}
        {tab === 'branches' ? (
          <BranchPanel branches={branches} busy={busy} onSwitch={props.onSwitch} onCreate={props.onCreate} onDelete={props.onDelete} />
        ) : null}
        {tab === 'log' ? <LogPanel entries={log} selectedHash={selectedCommitHash} onSelect={props.onSelectCommit} /> : null}
        {tab === 'commands' ? <CommandLogPanel entries={commands} /> : null}
      </div>

      {tab === 'changes' ? (
        <div className="sidebar-extra">
          <details className="fold">
            <summary>
              重置 <span className="fold-hint">Reset</span>
            </summary>
            <ResetBox busy={busy} status={status} onReset={props.onReset} />
          </details>
          <details className="fold">
            <summary>
              Stash <span className="fold-count">{stashes.length}</span>
            </summary>
            <StashPanel
              stashes={stashes}
              busy={busy}
              onPush={props.onStashPush}
              onApply={props.onStashApply}
              onPop={props.onStashPop}
              onDrop={props.onStashDrop}
            />
          </details>
        </div>
      ) : null}

      {tab === 'changes' ? (
        <CommitBox
          message={message}
          busy={busy}
          signOff={signOff}
          gpg={gpg}
          force={force}
          onChange={props.onChangeMessage}
          onSignOff={props.onSignOff}
          onGpg={props.onGpg}
          onForce={props.onForce}
          onCommit={props.onCommit}
        />
      ) : null}
    </aside>
  )
}
