import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { MenuIcon } from './ContextMenuIcons'
import Tooltip from './Tooltip'
import type { FileChange, RepoStatus } from '../types'

export const OTHER_EXTENSIONS_KEY = '__other__'
const NO_EXTENSION_KEY = '__none__'

export interface ExtensionFilterOption {
  key: string
  label: string
  count: number
}

export function getFileExtensionKey(path: string): string {
  const normalized = path.replaceAll('\\', '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return NO_EXTENSION_KEY
  return base.slice(dot).toLowerCase()
}

export function buildExtensionFilter(changes: FileChange[]): {
  options: ExtensionFilterOption[]
  topKeys: Set<string>
} {
  const counts = new Map<string, number>()
  for (const change of changes) {
    const ext = getFileExtensionKey(change.path)
    counts.set(ext, (counts.get(ext) ?? 0) + 1)
  }

  const sorted = [...counts.entries()].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

  if (sorted.length <= 10) {
    return {
      options: sorted.map(([key, count]) => ({
        key,
        label: key === NO_EXTENSION_KEY ? '无扩展名' : key,
        count,
      })),
      topKeys: new Set(sorted.map(([key]) => key)),
    }
  }

  const topNine = sorted.slice(0, 9)
  const rest = sorted.slice(9)
  const restCount = rest.reduce((sum, [, count]) => sum + count, 0)
  return {
    options: [
      ...topNine.map(([key, count]) => ({
        key,
        label: key === NO_EXTENSION_KEY ? '无扩展名' : key,
        count,
      })),
      {
        key: OTHER_EXTENSIONS_KEY,
        label: '其他扩展名',
        count: restCount,
      },
    ],
    topKeys: new Set(topNine.map(([key]) => key)),
  }
}

export function matchesExtensionFilter(change: FileChange, selectedExtensions: string[], topKeys: Set<string>): boolean {
  if (selectedExtensions.length === 0) return true
  const ext = getFileExtensionKey(change.path)
  if (selectedExtensions.includes(ext)) return true
  if (selectedExtensions.includes(OTHER_EXTENSIONS_KEY) && !topKeys.has(ext)) return true
  return false
}

interface ChangesPanelProps {
  status: RepoStatus | null
  selectedPath: string
  selectedStaged?: boolean
  searchQuery?: string
  selectedExtensions?: string[]
  busy: boolean
  onSelect: (change: FileChange) => void
  onToggle: (change: FileChange) => void
  onStageAll: (paths: string[]) => void
  onUndo: () => void
  onHide: (path: string) => void
  onDeleteFile: (change: FileChange) => void
}

interface ContextMenuState {
  x: number
  y: number
  change: FileChange
}

function statusText(change: FileChange): string {
  const index = change.index === '.' ? ' ' : change.index
  const worktree = change.worktree === '.' ? ' ' : change.worktree
  return `${index}${worktree}`
}

function Row({
  change,
  active,
  onSelect,
  onToggle,
  onContextMenu,
}: {
  change: FileChange
  active: boolean
  onSelect: () => void
  onToggle: () => void
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => void
}) {
  return (
    <div className={`row${active ? ' active' : ''}`} onContextMenu={onContextMenu}>
      <button type="button" className="row-path" onClick={onSelect} title={change.path}>
        <span className={`code kind-${change.kind}`}>{statusText(change)}</span>
        <span className="path">{change.origPath ? `${change.origPath} → ${change.path}` : change.path}</span>
      </button>
      <Tooltip
        item={{
          title: change.staged ? '取消暂存' : '暂存',
          description: (
            <>
              {change.staged ? (
                <>
                  取消暂存 <code>{change.path}</code>。
                </>
              ) : (
                <>
                  暂存工作区中的改动 <code>{change.path}</code>。
                </>
              )}
            </>
          ),
          command: change.staged ? `git reset -q HEAD -- ${change.path}` : `git add -- ${change.path}`,
        }}
      >
        <button type="button" className="mini" onClick={onToggle}>
          {change.staged ? '−' : '+'}
        </button>
      </Tooltip>
    </div>
  )
}

export default function ChangesPanel({
  status,
  selectedPath,
  selectedStaged = false,
  searchQuery = '',
  selectedExtensions = [],
  busy,
  onSelect,
  onToggle,
  onStageAll,
  onUndo,
  onHide,
  onDeleteFile,
}: ChangesPanelProps) {
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    function close(event: Event) {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null)
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') setMenu(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  function openMenu(event: ReactMouseEvent<HTMLDivElement>, change: FileChange) {
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, change })
  }

  const extensionFilter = useMemo(() => buildExtensionFilter(status?.changes ?? []), [status?.changes])
  const query = searchQuery.trim().toLowerCase()
  const filtered =
    status?.changes.filter((change) => {
      if (!matchesExtensionFilter(change, selectedExtensions, extensionFilter.topKeys)) return false
      if (!query) return true
      return change.path.toLowerCase().includes(query) || (change.origPath?.toLowerCase().includes(query) ?? false)
    }) ?? []
  const staged = filtered.filter((change) => change.staged)
  const unstaged = filtered.filter((change) => !change.staged)

  return (
    <div className="panel">
      {unstaged.length > 0 ? (
        <>
          <div className="section-title">
            未暂存 <span>{unstaged.length}</span>
          </div>
          {unstaged.map((change) => (
            <Row
              key={`u-${change.path}`}
              change={change}
              active={change.path === selectedPath && change.staged === selectedStaged}
              onSelect={() => onSelect(change)}
              onToggle={() => onToggle(change)}
              onContextMenu={(event) => openMenu(event, change)}
            />
          ))}
          <button type="button" className="ghost" onClick={() => onStageAll(unstaged.map((change) => change.path))} disabled={busy}>
            暂存所有
          </button>
        </>
      ) : null}

      {staged.length > 0 ? (
        <>
          <div className="section-title">
            已暂存 <span>{staged.length}</span>
          </div>
          {staged.map((change) => (
            <Row
              key={`s-${change.path}`}
              change={change}
              active={change.path === selectedPath && change.staged === selectedStaged}
              onSelect={() => onSelect(change)}
              onToggle={() => onToggle(change)}
              onContextMenu={(event) => openMenu(event, change)}
            />
          ))}
          <button type="button" className="ghost" onClick={onUndo} disabled={busy}>
            全部取消暂存
          </button>
        </>
      ) : null}

      {status && status.changes.length === 0 ? <p className="empty">工作区干净</p> : null}
      {status && status.changes.length > 0 && filtered.length === 0 ? <p className="empty">无匹配改动</p> : null}

      {menu ? (
        <div
          ref={menuRef}
          className="context-menu"
          style={{
            left: Math.min(menu.x, Math.max(8, globalThis.innerWidth - 180)),
            top: Math.min(menu.y, Math.max(8, globalThis.innerHeight - 110)),
          }}
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy || menu.change.kind === 'untracked' || menu.change.kind === 'ignored'}
            onClick={() => {
              onHide(menu.change.path)
              setMenu(null)
            }}
          >
            <MenuIcon name="eyeOff" />
            假定不变
          </button>
          {menu.change.kind === 'untracked' || menu.change.kind === 'ignored' ? <span className="context-hint">仅跟踪文件可用</span> : null}
          <button
            type="button"
            role="menuitem"
            className="danger"
            disabled={busy || menu.change.kind === 'deleted'}
            onClick={() => {
              onDeleteFile(menu.change)
              setMenu(null)
            }}
          >
            <MenuIcon name="trash" />
            删除
          </button>
        </div>
      ) : null}
    </div>
  )
}
