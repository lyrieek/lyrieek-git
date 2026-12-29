import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../../api'
import type { BranchInfo, CommitEntry, StashEntry } from '../../types'
import { messageOf } from '../../use-repo-data'
import { COMMAND_REGISTRY, getInitialValues, type CommandDef, type CommandParamDef, type CommandValue, type CommandValues } from './command-registry'
import CommitSelectField from './CommitSelectField'
import './CommandPaletteModal.css'

interface CommandPaletteModalProps {
  open: boolean
  project: string
  log: CommitEntry[]
  branches: BranchInfo | null
  remotes: api.RemoteInfo[]
  stashes: StashEntry[]
  onClose: () => void
  onRefresh: () => Promise<unknown>
}

interface ExecResult {
  kind: 'success' | 'error'
  text: string
}

function formatResultOutput(result: unknown): string {
  if (!result) return '执行完成'
  if (typeof result === 'string') return result || '执行完成'
  if (typeof result === 'object') {
    const obj = result as Record<string, unknown>
    if (typeof obj.content === 'string') {
      const clipped = obj.content.length > 4000 ? `${obj.content.slice(0, 4000)}\n…（已截断，共 ${obj.content.length} 字符）` : obj.content
      return clipped || '（空内容）'
    }
    const parts: string[] = []
    if (typeof obj.stdout === 'string' && obj.stdout.trim()) parts.push(obj.stdout.trim())
    if (typeof obj.stderr === 'string' && obj.stderr.trim()) parts.push(obj.stderr.trim())
    if (parts.length > 0) return parts.join('\n')
  }
  return '执行完成'
}

function matchesCommand(cmd: CommandDef, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const haystacks = [cmd.title, cmd.id, cmd.category, cmd.apiMethod, cmd.apiPath, cmd.summary, ...cmd.keywords]
  return haystacks.some((item) => item.toLowerCase().includes(q))
}

function validateRequiredParams(command: CommandDef, values: CommandValues): string | null {
  for (const param of command.params) {
    if (param.hiddenWhen?.(values) || param.disabledWhen?.(values)) continue
    if (!param.required) continue
    const raw = values[param.name]
    if (!raw || (typeof raw === 'string' && raw.trim() === '')) {
      return `请填写必填参数：${param.label}`
    }
  }
  return null
}

function CommandParamField({
  param,
  value,
  disabled,
  project,
  log,
  branches,
  remotes,
  stashes,
  onChange,
  onPopupOpenChange,
  extraHint,
}: {
  param: CommandParamDef
  value: CommandValue | undefined
  disabled: boolean
  project: string
  log: CommitEntry[]
  branches: BranchInfo | null
  remotes: api.RemoteInfo[]
  stashes: StashEntry[]
  onChange: (next: CommandValue) => void
  onPopupOpenChange: (open: boolean) => void
  extraHint?: string | null
}) {
  const strVal = typeof value === 'string' ? value : value ? String(value) : ''

  if (param.type === 'boolean') {
    return (
      <label className={`cp-check-field${disabled ? ' is-disabled' : ''}`}>
        <input type="checkbox" checked={value === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
        <span className="cp-check-label">
          <span>{param.label}</span>
          {param.description ? <span className="cp-field-desc">{param.description}</span> : null}
        </span>
      </label>
    )
  }

  let control = null
  if (param.type === 'commit') {
    control = (
      <CommitSelectField
        project={project}
        log={log}
        value={strVal}
        placeholder={param.placeholder}
        disabled={disabled}
        onChange={onChange}
        onPopupOpenChange={onPopupOpenChange}
      />
    )
  } else if (param.type === 'branch') {
    const locals = branches?.all ?? []
    const remoteRefs = param.includeRemotes ? (branches?.remotes ?? []) : []
    control = (
      <select className="cp-input" value={strVal} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{param.emptyLabel ?? '请选择分支…'}</option>
        {locals.length > 0 ? (
          <optgroup label="本地分支">
            {locals.map((name) => (
              <option key={`local-${name}`} value={name}>
                {name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {remoteRefs.length > 0 ? (
          <optgroup label="远程分支">
            {remoteRefs.map((name) => (
              <option key={`remote-${name}`} value={name}>
                {name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
    )
  } else if (param.type === 'remote') {
    control = (
      <select className="cp-input" value={strVal} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {param.allowEmpty ? <option value="">{param.emptyLabel ?? '默认远端'}</option> : <option value="">请选择远端…</option>}
        {remotes.map((item) => (
          <option key={item.name} value={item.name}>
            {item.name}
          </option>
        ))}
      </select>
    )
  } else if (param.type === 'stash') {
    control = (
      <select className="cp-input" value={strVal} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{stashes.length === 0 ? '暂无 Stash 记录' : '请选择 Stash…'}</option>
        {stashes.map((item) => (
          <option key={item.ref} value={item.ref}>
            {item.ref} — {item.message}
          </option>
        ))}
      </select>
    )
  } else if (param.type === 'select') {
    control = (
      <select className="cp-input" value={strVal} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {(param.options ?? []).map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    )
  } else if (param.type === 'textarea') {
    control = (
      <textarea
        className="cp-input cp-textarea"
        rows={3}
        value={strVal}
        disabled={disabled}
        placeholder={param.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  } else if (param.type === 'number') {
    control = (
      <input
        type="number"
        className="cp-input"
        min={param.min}
        value={strVal}
        disabled={disabled}
        placeholder={param.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  } else {
    control = (
      <input
        type="text"
        className="cp-input"
        value={strVal}
        disabled={disabled}
        placeholder={param.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <div className={`cp-field${disabled ? ' is-disabled' : ''}`}>
      <div className="cp-field-label">
        <span>{param.label}</span>
        {param.required ? <span className="cp-required">*</span> : null}
      </div>
      {control}
      {extraHint ? <div className="cp-field-hint">{extraHint}</div> : null}
      {param.description ? <div className="cp-field-desc">{param.description}</div> : null}
    </div>
  )
}

function CommandListView({
  commands,
  query,
  activeIndex,
  onQueryChange,
  onActiveIndexChange,
  onSelect,
}: {
  commands: CommandDef[]
  query: string
  activeIndex: number
  onQueryChange: (next: string) => void
  onActiveIndexChange: (idx: number) => void
  onSelect: (cmd: CommandDef) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const activeEl = listRef.current?.querySelector('.cp-cmd-item.active') as HTMLElement | null
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, commands])

  return (
    <>
      <div className="cp-search-wrap">
        <svg className="cp-search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input
          type="text"
          className="cp-search-input"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索 Git 命令或 API（如 cherry-pick、/api/commit、reset、push）…"
          autoFocus
        />
        <span className="cp-kbd">Ctrl+Shift+P</span>
      </div>

      <div className="cp-cmd-list" ref={listRef}>
        {commands.length === 0 ? <div className="cp-empty">没有匹配的命令或 API</div> : null}
        {commands.map((cmd, idx) => (
          <button
            key={cmd.id}
            type="button"
            className={`cp-cmd-item${idx === activeIndex ? ' active' : ''}${cmd.danger ? ' is-danger' : ''}`}
            onMouseEnter={() => onActiveIndexChange(idx)}
            onClick={() => onSelect(cmd)}
          >
            <div className="cp-cmd-item-main">
              <span className="cp-cmd-category">{cmd.category}</span>
              <span className="cp-cmd-title">{cmd.title}</span>
              <code className="cp-cmd-api">
                <span className={`cp-method is-${cmd.apiMethod.toLowerCase()}`}>{cmd.apiMethod}</span> {cmd.apiPath}
              </code>
            </div>
            <div className="cp-cmd-summary">{cmd.summary}</div>
          </button>
        ))}
      </div>

      <div className="cp-footer cp-list-footer">
        <span>↑↓ 选择</span>
        <span>Enter 打开表单</span>
        <span>Esc 关闭</span>
      </div>
    </>
  )
}

export default function CommandPaletteModal({ open, project, log, branches, remotes, stashes, onClose, onRefresh }: CommandPaletteModalProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectedCmd, setSelectedCmd] = useState<CommandDef | null>(null)
  const [values, setValues] = useState<CommandValues>({})
  const [executing, setExecuting] = useState(false)
  const [result, setResult] = useState<ExecResult | null>(null)
  const [copied, setCopied] = useState(false)
  const [childPopupOpen, setChildPopupOpen] = useState(false)
  const [mergeHint, setMergeHint] = useState<string | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)

  const filteredCommands = useMemo(() => COMMAND_REGISTRY.filter((cmd) => matchesCommand(cmd, query)), [query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIndex(0)
    setSelectedCmd(null)
    setValues({})
    setResult(null)
    setCopied(false)
    setChildPopupOpen(false)
    setMergeHint(null)
  }, [open, project])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) globalThis.clearTimeout(copyTimerRef.current)
    }
  }, [])

  // For cherry-pick, detect merge commits and suggest -m 1
  const cherryPickRef = selectedCmd?.id === 'cherry-pick' && values.mode === 'apply' && typeof values.ref === 'string' ? values.ref.trim() : ''
  useEffect(() => {
    if (!open || !project || !cherryPickRef) {
      setMergeHint(null)
      return
    }
    let cancelled = false
    api
      .fetchCommitSummary(project, cherryPickRef)
      .then((summary) => {
        if (cancelled) return
        if (summary.commit.parents.length > 1) {
          setMergeHint(`检测到合并提交（${summary.commit.parents.length} 个父提交），建议设置 -m 1`)
          setValues((prev) => (prev.mainline ? prev : { ...prev, mainline: 1 }))
        } else {
          setMergeHint(null)
        }
      })
      .catch(() => {
        if (!cancelled) setMergeHint(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, project, cherryPickRef])

  const openCommand = useCallback((cmd: CommandDef) => {
    setSelectedCmd(cmd)
    setValues(getInitialValues(cmd))
    setResult(null)
    setCopied(false)
    setMergeHint(null)
  }, [])

  const backToList = useCallback(() => {
    setSelectedCmd(null)
    setResult(null)
    setCopied(false)
    setChildPopupOpen(false)
    setMergeHint(null)
  }, [])

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (childPopupOpen) return
        event.preventDefault()
        if (selectedCmd) backToList()
        else onClose()
        return
      }
      if (selectedCmd) return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((prev) => (filteredCommands.length === 0 ? 0 : (prev + 1) % filteredCommands.length))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((prev) => (filteredCommands.length === 0 ? 0 : (prev - 1 + filteredCommands.length) % filteredCommands.length))
      } else if (event.key === 'Enter' && filteredCommands[activeIndex]) {
        event.preventDefault()
        openCommand(filteredCommands[activeIndex])
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, childPopupOpen, selectedCmd, filteredCommands, activeIndex, backToList, onClose, openCommand])

  if (!open) return null

  const commandPreview = selectedCmd ? selectedCmd.buildCommand(values) : ''

  async function handleCopy() {
    if (!commandPreview) return
    try {
      await navigator.clipboard.writeText(commandPreview)
      setCopied(true)
      if (copyTimerRef.current !== null) globalThis.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = globalThis.setTimeout(() => setCopied(false), 1800)
    } catch {
      setResult({ kind: 'error', text: '复制命令失败，请手动选中复制' })
    }
  }

  async function handleExecute() {
    if (!selectedCmd || executing) return
    if (!project) {
      setResult({ kind: 'error', text: '请先选择一个项目' })
      return
    }
    const validationError = validateRequiredParams(selectedCmd, values)
    if (validationError) {
      setResult({ kind: 'error', text: validationError })
      return
    }
    setExecuting(true)
    setResult(null)
    let nextResult: ExecResult = { kind: 'success', text: '执行完成' }
    try {
      const output = await selectedCmd.execute(project, values)
      nextResult = { kind: 'success', text: formatResultOutput(output) }
    } catch (err) {
      nextResult = { kind: 'error', text: messageOf(err) }
    } finally {
      await onRefresh()
      setExecuting(false)
    }
    setResult(nextResult)
  }

  return (
    <div className="modal-backdrop cp-backdrop" onClick={onClose}>
      <div className="modal-panel cp-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="命令面板">
        {selectedCmd ? (
          <>
            <div className="cp-form-head">
              <button type="button" className="cp-back-btn" onClick={backToList}>
                ← 返回
              </button>
              <div className="cp-form-title-wrap">
                <div className="cp-form-title">{selectedCmd.title}</div>
                <div className="cp-form-api-line">
                  <code className="cp-cmd-api">
                    <span className={`cp-method is-${selectedCmd.apiMethod.toLowerCase()}`}>{selectedCmd.apiMethod}</span> {selectedCmd.apiPath}
                  </code>
                  <span className="cp-form-summary">{selectedCmd.summary}</span>
                </div>
              </div>
            </div>

            <div className="cp-form-body">
              {selectedCmd.params.map((param) => {
                if (param.hiddenWhen?.(values)) return null
                const disabled = Boolean(param.disabledWhen?.(values))
                const extraHint = selectedCmd.id === 'cherry-pick' && param.name === 'mainline' ? mergeHint : null
                return (
                  <CommandParamField
                    key={param.name}
                    param={param}
                    value={values[param.name]}
                    disabled={disabled}
                    project={project}
                    log={log}
                    branches={branches}
                    remotes={remotes}
                    stashes={stashes}
                    onChange={(next) => setValues((prev) => ({ ...prev, [param.name]: next }))}
                    onPopupOpenChange={setChildPopupOpen}
                    extraHint={extraHint}
                  />
                )
              })}

              <div className="cp-preview-box">
                <div className="cp-preview-label">命令预览</div>
                <pre className="cp-preview-cmd">{commandPreview}</pre>
              </div>

              {result ? (
                <div className={`cp-result is-${result.kind}`} role={result.kind === 'error' ? 'alert' : 'status'}>
                  <div className="cp-result-head">{result.kind === 'success' ? '执行成功' : '执行失败'}</div>
                  <pre className="cp-result-body">{result.text}</pre>
                </div>
              ) : null}
            </div>

            <div className="cp-footer cp-form-footer">
              <span className="cp-footer-hint">Esc 返回命令列表</span>
              <div className="cp-footer-actions">
                <button type="button" className="cp-btn" onClick={handleCopy}>
                  {copied ? '已复制 ✓' : '复制命令'}
                </button>
                <button
                  type="button"
                  className={`cp-btn ${selectedCmd.danger ? 'is-danger' : 'is-primary'}`}
                  disabled={executing}
                  onClick={handleExecute}
                >
                  {executing ? '执行中…' : '执行'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <CommandListView
            commands={filteredCommands}
            query={query}
            activeIndex={activeIndex}
            onQueryChange={setQuery}
            onActiveIndexChange={setActiveIndex}
            onSelect={openCommand}
          />
        )}
      </div>
    </div>
  )
}
