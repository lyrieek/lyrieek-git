import { useEffect, useRef, useState } from 'react'
import type { Project } from '../types'
import ProjectIcon from './ProjectIcon'
import './ProjectSelectPopover.css'

interface ProjectSelectPopoverProps {
  projects: Project[]
  project: string
  onProject: (name: string) => void
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="project-select-chevron">
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function ProjectSelectPopover({ projects, project, onProject }: ProjectSelectPopoverProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    inputRef.current?.focus()

    function close(event: Event) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const selectedProject = projects.find((item) => item.name === project) ?? null
  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? projects.filter((item) => item.name.toLowerCase().includes(keyword) || item.projectPath.toLowerCase().includes(keyword))
    : projects

  function selectProject(name: string) {
    setOpen(false)
    if (name !== project) onProject(name)
  }

  return (
    <div className="field">
      <span>项目</span>
      <div className="popover-root" ref={rootRef}>
        <button
          type="button"
          className="project-select-trigger"
          onClick={() => setOpen((value) => !value)}
          disabled={projects.length === 0}
          aria-haspopup="listbox"
          aria-expanded={open}
          title={selectedProject ? `${selectedProject.name} (${selectedProject.projectPath})` : '切换项目'}
        >
          {selectedProject ? <ProjectIcon name={selectedProject.name} hasIcon={selectedProject.hasIcon} /> : null}
          <span className="project-select-label">{project || '暂无项目'}</span>
          <ChevronDownIcon />
        </button>

        {open ? (
          <div className="popover popover-left project-select-popover">
            <div className="popover-head">
              项目列表 <span>{projects.length}</span>
            </div>
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && filtered.length > 0) {
                  event.preventDefault()
                  selectProject(filtered[0].name)
                }
              }}
              placeholder="搜索项目名称或路径…"
              aria-label="搜索项目"
            />
            <div className="popover-list" role="listbox" aria-label="项目列表">
              {filtered.length === 0 ? (
                <p className="empty">{projects.length === 0 ? '暂无项目' : '没有匹配的项目'}</p>
              ) : (
                filtered.map((item) => {
                  const active = item.name === project
                  return (
                    <button
                      key={item.name}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={active ? 'project-option active' : 'project-option'}
                      onClick={() => selectProject(item.name)}
                      title={item.projectPath}
                    >
                      <span className="project-option-main">
                        <span className="project-option-title">
                          <ProjectIcon name={item.name} hasIcon={item.hasIcon} />
                          <span className="project-option-name">{item.name}</span>
                        </span>
                        {active ? <span className="project-option-check">✓</span> : null}
                      </span>
                      <span className="project-option-path">{item.projectPath}</span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
