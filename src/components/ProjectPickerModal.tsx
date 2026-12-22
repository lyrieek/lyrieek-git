import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api'
import type { FsDirEntry, FsRoot, Project } from '../types'
import { messageOf } from '../use-repo-data'
import './ProjectPickerModal.css'

interface ProjectPickerModalProps {
  open: boolean
  projects: Project[]
  activeProject: string
  onClose: () => void
  onSelectProject: (name: string) => void
  onProjectsChanged: (projects: Project[], nextActive?: string) => void
}

type ModalTab = 'browse' | 'saved'

function formatAddedAt(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path
        d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.5 1.6H16a1.5 1.5 0 0 1 1.5 1.5v7.4A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function DirectoryBrowser({
  activeProjectPath,
  onImported,
}: {
  activeProjectPath: string
  onImported: (projects: Project[], message: string, firstAdded?: string) => void
}) {
  const [roots, setRoots] = useState<FsRoot[]>([])
  const [currentPath, setCurrentPath] = useState('')
  const [pathInput, setPathInput] = useState('')
  const [parentPath, setParentPath] = useState<string | null>(null)
  const [dirs, setDirs] = useState<FsDirEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const navigate = useCallback(async (target?: string) => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.fetchFsDirs(target)
      setCurrentPath(result.path)
      setPathInput(result.path)
      setParentPath(result.parent)
      setDirs(result.dirs)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    api
      .fetchFsRoots()
      .then(setRoots)
      .catch(() => setRoots([]))
    navigate(activeProjectPath)
  }, [activeProjectPath, navigate])

  async function handleScan() {
    const target = pathInput.trim() || currentPath
    if (!target) return
    setScanning(true)
    setError(null)
    try {
      const res = await api.scanProjects(target)
      const list = await api.fetchProjects()
      const msg =
        res.added.length > 0
          ? `已导入 ${res.added.length} 个 Git 项目${res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 个已存在）` : ''}`
          : res.skippedCount > 0
            ? `扫描完成，发现 ${res.skippedCount} 个项目均已在列表中`
            : '该目录下未扫描到有效 Git 仓库'
      onImported(list, msg, res.added[0]?.name)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className="picker-body">
      {roots.length > 0 ? (
        <div className="picker-roots" aria-label="盘符与根目录">
          {roots.map((root) => {
            const active = currentPath.toLowerCase().startsWith(root.path.toLowerCase()) && root.kind === 'drive'
            return (
              <button
                key={root.path}
                type="button"
                className={`picker-root${active ? ' active' : ''}`}
                onClick={() => navigate(root.path)}
                disabled={loading || scanning}
              >
                {root.label}
              </button>
            )
          })}
        </div>
      ) : null}

      <form
        className="picker-path-row"
        onSubmit={(event) => {
          event.preventDefault()
          if (pathInput.trim()) navigate(pathInput.trim())
        }}
      >
        <button type="button" onClick={() => parentPath && navigate(parentPath)} disabled={!parentPath || loading || scanning} title="返回上级目录">
          ↑ 上级
        </button>
        <input value={pathInput} onChange={(event) => setPathInput(event.target.value)} placeholder="粘贴或输入目录路径…" disabled={scanning} />
        <button type="submit" disabled={loading || scanning || pathInput.trim() === ''}>
          前往
        </button>
      </form>

      {error ? <div className="picker-error">{error}</div> : null}

      <div className="picker-list" role="listbox" aria-label="子目录列表">
        {loading ? (
          <p className="empty">读取目录中…</p>
        ) : dirs.length === 0 ? (
          <p className="empty">当前目录下没有子文件夹</p>
        ) : (
          dirs.map((dir) => (
            <button key={dir.path} type="button" className="picker-dir" onClick={() => navigate(dir.path)} disabled={scanning}>
              <FolderIcon />
              <span className="picker-dir-name">{dir.name}</span>
              {dir.isGit ? <span className="picker-git-badge">.git</span> : null}
            </button>
          ))
        )}
      </div>

      <div className="picker-foot">
        <span className="picker-current" title={currentPath}>
          当前：{currentPath || '—'}
        </span>
        <button type="button" className="primary" onClick={handleScan} disabled={loading || scanning || !currentPath}>
          {scanning ? '扫描中…' : '扫描并导入'}
        </button>
      </div>
    </div>
  )
}

function SavedProjectsList({
  projects,
  activeProject,
  onSelect,
  onProjectsChanged,
}: {
  projects: Project[]
  activeProject: string
  onSelect: (name: string) => void
  onProjectsChanged: (projects: Project[], nextActive?: string) => void
}) {
  const [tagInputs, setTagInputs] = useState<Record<string, string>>({})
  const [busyName, setBusyName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function saveTags(project: Project, nextTags: string[]) {
    setBusyName(project.name)
    setError(null)
    try {
      await api.updateProject(project.name, { tags: nextTags })
      const list = await api.fetchProjects()
      onProjectsChanged(list)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusyName(null)
    }
  }

  async function handleAddTag(project: Project) {
    const tag = (tagInputs[project.name] ?? '').trim()
    if (!tag) return
    if (!project.tags.includes(tag)) {
      await saveTags(project, [...project.tags, tag])
    }
    setTagInputs((prev) => ({ ...prev, [project.name]: '' }))
  }

  async function handleRemove(name: string) {
    setBusyName(name)
    setError(null)
    try {
      const res = await api.removeProject(name)
      const list = await api.fetchProjects()
      if (res.selected) onProjectsChanged(list, res.selected)
      else onProjectsChanged(list)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusyName(null)
    }
  }

  return (
    <div className="picker-body">
      {error ? <div className="picker-error">{error}</div> : null}
      <div className="picker-saved-list">
        {projects.map((item) => {
          const isCurrent = item.name === activeProject
          const isMissing = item.exists === false
          const disabled = busyName === item.name
          return (
            <div key={item.name} className={`picker-saved-item${isCurrent ? ' active' : ''}${isMissing ? ' missing' : ''}`}>
              <div className="picker-saved-head">
                <button
                  type="button"
                  className="picker-saved-name"
                  onClick={() => onSelect(item.name)}
                  disabled={disabled || isMissing}
                  title={isMissing ? '项目路径不存在' : ''}
                >
                  <span>{item.name}</span>
                  {isCurrent ? <span className="chip">当前</span> : null}
                  {isMissing ? <span className="chip danger">路径不存在</span> : null}
                </button>
                <span className="picker-saved-time">加入：{formatAddedAt(item.addedAt)}</span>
                <button
                  type="button"
                  className="mini"
                  onClick={() => handleRemove(item.name)}
                  disabled={disabled || projects.length <= 1}
                  title={projects.length <= 1 ? '至少保留一个项目' : '从列表中移除'}
                >
                  ✕
                </button>
              </div>
              <div className="picker-saved-path" title={item.projectPath}>
                {item.projectPath}
              </div>
              <div className="picker-tags-row">
                {item.tags.map((tag) => (
                  <span key={tag} className="picker-tag">
                    {tag}
                    <button
                      type="button"
                      onClick={() =>
                        saveTags(
                          item,
                          item.tags.filter((t) => t !== tag),
                        )
                      }
                      disabled={disabled}
                      aria-label={`移除标签 ${tag}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <form
                  className="picker-tag-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    handleAddTag(item)
                  }}
                >
                  <input
                    value={tagInputs[item.name] ?? ''}
                    onChange={(event) => setTagInputs((prev) => ({ ...prev, [item.name]: event.target.value }))}
                    placeholder="+ tag"
                    disabled={disabled}
                  />
                </form>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function ProjectPickerModal({ open, projects, activeProject, onClose, onSelectProject, onProjectsChanged }: ProjectPickerModalProps) {
  const [tab, setTab] = useState<ModalTab>('browse')
  const [notice, setNotice] = useState<string | null>(null)
  const onProjectsChangedRef = useRef(onProjectsChanged)
  onProjectsChangedRef.current = onProjectsChanged

  useEffect(() => {
    if (!open || tab !== 'saved') return
    let cancelled = false
    api
      .fetchProjects()
      .then((list) => {
        if (!cancelled) onProjectsChangedRef.current(list)
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [open, tab])

  useEffect(() => {
    if (!open) return
    setNotice(null)
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const activeObj = projects.find((item) => item.name === activeProject)

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label="项目管理与目录扫描">
        <div className="modal-head">
          <div className="modal-title">项目管理</div>
          <div className="modal-tabs">
            <button type="button" className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>
              浏览导入
            </button>
            <button type="button" className={tab === 'saved' ? 'active' : ''} onClick={() => setTab('saved')}>
              已保存 ({projects.length})
            </button>
          </div>
          <button type="button" className="mini" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        {notice ? <div className="picker-notice">{notice}</div> : null}

        {tab === 'browse' ? (
          <DirectoryBrowser
            activeProjectPath={activeObj?.projectPath ?? ''}
            onImported={(nextProjects, message, firstAdded) => {
              setNotice(message)
              onProjectsChanged(nextProjects, firstAdded)
            }}
          />
        ) : (
          <SavedProjectsList
            projects={projects}
            activeProject={activeProject}
            onSelect={(name) => {
              onSelectProject(name)
              onClose()
            }}
            onProjectsChanged={onProjectsChanged}
          />
        )}
      </div>
    </div>
  )
}
