import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type {
  CommitConfigKey,
  CommitOptions,
  GitConfigScope,
  RepoCommitDefaults,
  RepoCommitSetting,
  RepoIdentity,
  RepoInProgress,
  RepoStatus,
} from '../../types'
import { useUiSettings } from '../../use-ui-settings'
import { DEFAULT_COMMIT_OPTIONS } from '../../use-workspace-actions'
import Tooltip, { type TooltipItem } from '../Tooltip'
import { applyGitmojiInsert, type GitmojiEntry } from './gitmoji'
import GitmojiPickerPopover from './GitmojiPickerPopover'
import './CommitBox.css'

interface CommitBoxProps {
  project: string
  status: RepoStatus | null
  inProgress: RepoInProgress
  message: string
  busy: boolean
  signOff: boolean
  gpg: boolean
  gpgChecking?: boolean
  commitDefaults: RepoCommitDefaults | null
  identity: RepoIdentity | null
  commitOptions: CommitOptions
  promotingKey: CommitConfigKey | null
  onChange: (value: string) => void
  onSignOff: (value: boolean) => void
  onGpg: (value: boolean) => void
  onCommitOptions: (next: CommitOptions) => void
  onPromoteCommitSetting: (key: CommitConfigKey) => void
  onCommit: () => void
}

function ChevronUpIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SmileIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M8.5 14.5c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="9" cy="10" r="1.2" fill="currentColor" />
      <circle cx="15" cy="10" r="1.2" fill="currentColor" />
    </svg>
  )
}

function hasActiveCommitOptions(options: CommitOptions): boolean {
  return Boolean(
    options.authorName.trim() ||
    options.authorEmail.trim() ||
    options.authorDate.trim() ||
    options.committerDate.trim() ||
    options.allowEmpty ||
    options.amend ||
    options.noVerify,
  )
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatIsoNow(): string {
  const now = new Date()
  const offsetMin = -now.getTimezoneOffset()
  const sign = offsetMin >= 0 ? '+' : '-'
  const absMin = Math.abs(offsetMin)
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}T${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}${sign}${pad2(Math.floor(absMin / 60))}:${pad2(absMin % 60)}`
}

const SCOPE_LABELS: Record<Exclude<GitConfigScope, null>, string> = {
  local: '工作目录设置',
  worktree: '工作树设置',
  global: '继承全局设置',
  system: '继承系统设置',
}

function buildConfigTooltip(
  title: string,
  baseDescription: ReactNode,
  command: string,
  checked: boolean,
  setting: RepoCommitSetting | null | undefined,
  promoting: boolean,
  onPromote: () => void,
): TooltipItem {
  if (!setting) {
    return { title, description: baseDescription, command }
  }

  const enabledText = setting.enabled ? '已启用' : '未启用'
  const scopeText = setting.scope ? SCOPE_LABELS[setting.scope] : '未配置，默认未启用'
  const isLocalLike = setting.scope === 'local' || setting.scope === 'worktree'
  const hasDifferentGlobal = isLocalLike && setting.globalEnabled !== null && setting.globalEnabled !== setting.enabled
  const isManualOverride = checked !== setting.enabled

  return {
    title,
    description: (
      <>
        <div>{baseDescription}</div>
        <div className="tooltip-config-status">
          <div>
            当前默认：<strong>{setting.scope ? enabledText : '未配置'}</strong>（{scopeText}
            {hasDifferentGlobal ? `；全局为：${setting.globalEnabled ? '已启用' : '未启用'}` : ''}）
          </div>
          {isManualOverride ? (
            <div className="tooltip-config-override">本次会话已手动{checked ? '勾选' : '取消'}（仅影响本次提交，不改 Git 配置）</div>
          ) : null}
          {setting.scope === 'local' ? (
            <div className="tooltip-config-actions">
              <button type="button" className="tooltip-action-btn" disabled={promoting} onClick={onPromote}>
                {promoting ? '正在改为全局…' : hasDifferentGlobal ? '覆盖为全局' : '改为全局'}
              </button>
              <span className="tooltip-config-hint">
                {hasDifferentGlobal ? '将覆盖原全局设置并取消工作目录设置' : '写入全局设置并取消工作目录设置'}
              </span>
            </div>
          ) : null}
        </div>
      </>
    ),
    command,
  }
}

const commitItem: TooltipItem = {
  title: '提交（Commit）',
  description: (
    <>
      将暂存区（index）中的改动生成一次提交。提交信息通过 <code>git commit -F -</code> 从标准输入读取，<strong>不会拼进命令行</strong>。
    </>
  ),
  command: 'git commit -F -',
}

function CommitOptionsPopover({
  anchorRef,
  identity,
  options,
  signOff,
  signOffItem,
  onSignOff,
  onChange,
  onClose,
}: {
  anchorRef: React.RefObject<HTMLDivElement | null>
  identity: RepoIdentity | null
  options: CommitOptions
  signOff: boolean
  signOffItem: TooltipItem
  onSignOff: (value: boolean) => void
  onChange: (next: CommitOptions) => void
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const active = hasActiveCommitOptions(options)

  function updateAuthorDate(nextDate: string) {
    const shouldSyncCommitter = options.committerDate === '' || options.committerDate === options.authorDate
    onChange({
      ...options,
      authorDate: nextDate,
      committerDate: shouldSyncCommitter ? nextDate : options.committerDate,
    })
  }

  useLayoutEffect(() => {
    function update() {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (!anchor || !panel) return
      const rect = anchor.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const left = Math.min(Math.max(margin, rect.right + gap), Math.max(margin, globalThis.innerWidth - box.width - margin))
      const rawTop = rect.top - box.height - gap
      const top = Math.max(margin, rawTop)
      setPos({ left, top })
    }
    update()
    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', update, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', update, true)
    }
  }, [anchorRef])

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      const insideTooltip = target instanceof Element && Boolean(target.closest('.tooltip-panel'))
      if (!anchorRef.current?.contains(target) && !panelRef.current?.contains(target) && !insideTooltip) onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [anchorRef, onClose])

  return createPortal(
    <div
      ref={panelRef}
      className="popover commit-options-popover"
      role="dialog"
      aria-label="更多提交参数"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        right: 'auto',
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="commit-options-head">
        <strong>更多提交参数</strong>
        <button type="button" className="commit-options-reset" disabled={!active} onClick={() => onChange(DEFAULT_COMMIT_OPTIONS)}>
          清空
        </button>
      </div>

      <div className="commit-options-fields">
        <label className="commit-option-field">
          <span className="commit-option-label">
            作者名称 <code>GIT_AUTHOR_NAME</code>
          </span>
          <input
            type="text"
            value={options.authorName}
            placeholder={identity?.name ? `默认: ${identity.name}` : '留空使用 Git 配置'}
            onChange={(event) => onChange({ ...options, authorName: event.target.value })}
          />
        </label>

        <label className="commit-option-field">
          <span className="commit-option-label">
            作者邮箱 <code>GIT_AUTHOR_EMAIL</code>
          </span>
          <input
            type="text"
            value={options.authorEmail}
            placeholder={identity?.email ? `默认: ${identity.email}` : '留空使用 Git 配置'}
            onChange={(event) => onChange({ ...options, authorEmail: event.target.value })}
          />
        </label>

        <div className="commit-option-field">
          <span className="commit-option-label">
            作者时间 <code>GIT_AUTHOR_DATE</code>
          </span>
          <div className="commit-option-input-row">
            <input
              type="text"
              value={options.authorDate}
              placeholder="如 2026-12-15T22:00:00+08:00"
              onChange={(event) => updateAuthorDate(event.target.value)}
            />
            <button type="button" className="commit-option-now" onClick={() => updateAuthorDate(formatIsoNow())}>
              此刻
            </button>
          </div>
        </div>

        <div className="commit-option-field">
          <span className="commit-option-label">
            提交时间 <code>GIT_COMMITTER_DATE</code>
          </span>
          <div className="commit-option-input-row">
            <input
              type="text"
              value={options.committerDate}
              placeholder="如 2026-12-15T22:00:00+08:00"
              onChange={(event) => onChange({ ...options, committerDate: event.target.value })}
            />
            <button type="button" className="commit-option-now" onClick={() => onChange({ ...options, committerDate: formatIsoNow() })}>
              此刻
            </button>
          </div>
        </div>
      </div>

      <div className="commit-options-checks">
        <Tooltip item={signOffItem}>
          <label className="check">
            <input type="checkbox" checked={signOff} onChange={(event) => onSignOff(event.target.checked)} />
            <span>署名确认 / 追加 Signed-off-by (-s)</span>
          </label>
        </Tooltip>
        <label className="check">
          <input type="checkbox" checked={options.allowEmpty} onChange={(event) => onChange({ ...options, allowEmpty: event.target.checked })} />
          <span>允许空提交 (--allow-empty)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={options.amend} onChange={(event) => onChange({ ...options, amend: event.target.checked })} />
          <span>修补上次提交 (--amend)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={options.noVerify} onChange={(event) => onChange({ ...options, noVerify: event.target.checked })} />
          <span>跳过 Hooks (--no-verify)</span>
        </label>
      </div>

      <div className="commit-options-foot">提交成功后将自动重置以上临时参数</div>
    </div>,
    document.body,
  )
}

export default function CommitBox({
  project,
  status,
  inProgress,
  message,
  busy,
  signOff,
  gpg,
  gpgChecking = false,
  commitDefaults,
  identity,
  commitOptions,
  promotingKey,
  onChange,
  onSignOff,
  onGpg,
  onCommitOptions,
  onPromoteCommitSetting,
  onCommit,
}: CommitBoxProps) {
  const { settings } = useUiSettings()
  const [moreOpen, setMoreOpen] = useState(false)
  const [gitmojiOpen, setGitmojiOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const gitmojiBtnRef = useRef<HTMLButtonElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)
  const hasExtraOptions = hasActiveCommitOptions(commitOptions) || signOff !== (commitDefaults?.signOff.enabled ?? false)

  function handleInsertGitmoji(entry: GitmojiEntry, keepOpen: boolean) {
    const el = textareaRef.current
    const start = pendingCaretRef.current ?? el?.selectionStart ?? message.length
    const end = pendingCaretRef.current ?? el?.selectionEnd ?? message.length
    const { next, caret } = applyGitmojiInsert(message, entry, {
      format: settings.gitmoji.format,
      insertPosition: settings.gitmoji.insertPosition,
      autoPrefix: settings.gitmoji.autoPrefix,
      selectionStart: start,
      selectionEnd: end,
    })
    onChange(next)
    if (keepOpen) {
      pendingCaretRef.current = caret
      return
    }
    pendingCaretRef.current = null
    setGitmojiOpen(false)
    globalThis.requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      target.setSelectionRange(caret, caret)
    })
  }

  const signOffItem = buildConfigTooltip(
    '签名（Sign-off）',
    <>
      在提交信息末尾追加 <code>Signed-off-by:</code> 签名行，表示对该提交承担原创者证书（DCO）责任。
    </>,
    'git commit -s',
    signOff,
    commitDefaults?.signOff,
    promotingKey === 'commit.signoff',
    () => onPromoteCommitSetting('commit.signoff'),
  )

  const gpgItem = buildConfigTooltip(
    'GPG 签名',
    <>
      使用配置的 GPG 密钥对本次提交进行加密签名，远程仓库中将显示 <strong>Verified</strong> 标识。
    </>,
    'git commit -S',
    gpg,
    commitDefaults?.gpgSign,
    promotingKey === 'commit.gpgsign',
    () => onPromoteCommitSetting('commit.gpgsign'),
  )

  return (
    <div className="commit-box">
      <textarea
        ref={textareaRef}
        value={message}
        onChange={(event) => {
          pendingCaretRef.current = null
          onChange(event.target.value)
        }}
        onFocus={() => {
          pendingCaretRef.current = null
        }}
        onSelect={() => {
          pendingCaretRef.current = null
        }}
        placeholder="提交信息…"
        rows={3}
      />
      <div className="commit-actions">
        <Tooltip item={gpgItem}>
          <label className="check">
            <input type="checkbox" checked={gpg} disabled={gpgChecking} onChange={(event) => onGpg(event.target.checked)} />
            <span>{gpgChecking ? 'GPG 检查中…' : 'GPG'}</span>
          </label>
        </Tooltip>
        <button
          ref={gitmojiBtnRef}
          type="button"
          className={`commit-gitmoji-btn${gitmojiOpen ? ' is-open' : ''}`}
          aria-expanded={gitmojiOpen}
          aria-label="插入 Gitmoji"
          title="插入 Gitmoji"
          onClick={() => setGitmojiOpen((prev) => !prev)}
          disabled={busy}
        >
          <SmileIcon />
          <span>Gitmoji</span>
        </button>
        <div className="commit-submit-group" ref={groupRef}>
          <Tooltip item={commitItem}>
            <button type="button" className="primary commit-submit-btn" onClick={onCommit} disabled={busy || message.trim() === ''}>
              提交
            </button>
          </Tooltip>
          <button
            type="button"
            className={`commit-more-btn${hasExtraOptions ? ' is-active' : ''}${moreOpen ? ' is-open' : ''}`}
            aria-expanded={moreOpen}
            aria-label="更多提交参数"
            title="更多提交参数"
            onClick={() => setMoreOpen((prev) => !prev)}
            disabled={busy}
          >
            <ChevronUpIcon />
          </button>
        </div>
      </div>

      {gitmojiOpen ? (
        <GitmojiPickerPopover
          anchorRef={gitmojiBtnRef}
          project={project}
          changes={status?.changes ?? []}
          commitOptions={commitOptions}
          inProgress={inProgress}
          onSelect={handleInsertGitmoji}
          onClose={() => {
            pendingCaretRef.current = null
            setGitmojiOpen(false)
          }}
        />
      ) : null}

      {moreOpen ? (
        <CommitOptionsPopover
          anchorRef={groupRef}
          identity={identity}
          options={commitOptions}
          signOff={signOff}
          signOffItem={signOffItem}
          onSignOff={onSignOff}
          onChange={onCommitOptions}
          onClose={() => setMoreOpen(false)}
        />
      ) : null}
    </div>
  )
}
