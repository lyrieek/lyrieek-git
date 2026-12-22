import { useEffect, useRef } from 'react'
import * as api from '../../api'
import type { ProjectMeta } from '../../types'
import { MenuIcon } from '../ContextMenuIcons'

export const MAX_COPY_LINE_CHARS = 100_000

export interface DiffContextTarget {
  x: number
  y: number
  filePath: string
  lineNumber: number | null
  text: string
  truncated?: boolean
  refForWeb: string
  commitRef?: string
  disableRemoteOpen?: boolean
}

interface DiffLineContextMenuProps {
  project: string
  meta: ProjectMeta | null
  target: DiffContextTarget | null
  onClose: () => void
  onNotice: (message: string) => void
  onWarn: (message: string) => void
}

function joinLocalPath(base: string, rel: string, platform: string): string {
  const sep = platform === 'win32' ? '\\' : '/'
  const cleanBase = base.replace(/[\\/]+$/u, '')
  const cleanRel = rel
    .replace(/^[\\/]+/u, '')
    .replaceAll('/', sep)
    .replaceAll('\\', sep)
  return `${cleanBase}${sep}${cleanRel}`
}

function buildRemoteUrl(meta: ProjectMeta, ref: string, filePath: string, lineNumber: number | null): string | null {
  if (!meta.remoteWeb) return null
  const encodedPath = filePath
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
  const encodedRef = encodeURIComponent(ref || 'HEAD')
  const lineAnchor = lineNumber ? `#L${lineNumber}` : ''
  if (meta.remoteWeb.provider === 'gitlab') {
    return `${meta.remoteWeb.baseUrl}/-/blob/${encodedRef}/${encodedPath}${lineAnchor}`
  }
  return `${meta.remoteWeb.baseUrl}/blob/${encodedRef}/${encodedPath}${lineAnchor}`
}

export default function DiffLineContextMenu({ project, meta, target, onClose, onNotice, onWarn }: DiffLineContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!target) return
    function close(event: Event) {
      if (!menuRef.current?.contains(event.target as Node)) onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    globalThis.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
      globalThis.removeEventListener('scroll', close, true)
    }
  }, [target, onClose])

  if (!target) return null

  const isWindows = meta?.platform === 'win32'
  const isLineEmpty = target.text.trim() === ''
  const remoteLabel = meta?.remoteWeb ? `在 ${meta.remoteWeb.label} 中打开` : '在 GitHub/GitLab 中打开'

  async function handleCopyRef() {
    if (!target) return
    const localPath = meta ? joinLocalPath(meta.projectPath, target.filePath, meta.platform) : target.filePath
    const refText = target.lineNumber ? `${localPath}:${target.lineNumber}` : localPath
    try {
      await navigator.clipboard.writeText(refText)
      onNotice(`已复制引用：${refText}`)
    } catch {
      onWarn('复制引用失败，请检查剪贴板权限')
    }
    onClose()
  }

  async function handleCopyLine() {
    if (!target) return
    let fullText = target.text
    if (target.truncated && target.commitRef && target.lineNumber) {
      try {
        const res = await api.fetchCommitFileLines(
          project,
          target.commitRef,
          target.filePath,
          target.lineNumber,
          target.lineNumber,
          MAX_COPY_LINE_CHARS + 5,
        )
        const fetched = res.lines[0]?.text
        if (typeof fetched === 'string') fullText = fetched
      } catch {
        // fallback to displayed text
      }
    }

    const overLimit = fullText.length > MAX_COPY_LINE_CHARS
    const toCopy = overLimit ? fullText.slice(0, MAX_COPY_LINE_CHARS) : fullText
    try {
      await navigator.clipboard.writeText(toCopy)
      if (overLimit) {
        onWarn(`该行超过 ${MAX_COPY_LINE_CHARS.toLocaleString()} 字符，已截断为前 10 万字符复制`)
      } else {
        onNotice('已复制该行代码')
      }
    } catch {
      onWarn('复制失败，请检查剪贴板权限')
    }
    onClose()
  }

  function handleOpenRemote() {
    if (!target || !meta?.remoteWeb || target.disableRemoteOpen) return
    const url = buildRemoteUrl(meta, target.refForWeb, target.filePath, target.lineNumber)
    if (url) globalThis.open(url, '_blank', 'noopener,noreferrer')
    onClose()
  }

  async function handleOpenExplorer() {
    if (!target) return
    try {
      await api.openInExplorer(project, target.filePath)
    } catch {
      onWarn('无法打开 Explorer 定位该文件')
    }
    onClose()
  }

  const left = Math.min(target.x, Math.max(8, globalThis.innerWidth - 220))
  const top = Math.min(target.y, Math.max(8, globalThis.innerHeight - 170))

  return (
    <div ref={menuRef} className="context-menu diff-context-menu" style={{ left, top }} role="menu">
      <button type="button" role="menuitem" onClick={handleCopyRef}>
        <MenuIcon name="link" />
        复制引用{target.lineNumber ? ` (:${target.lineNumber})` : ''}
      </button>
      <button type="button" role="menuitem" onClick={handleCopyLine} disabled={isLineEmpty}>
        <MenuIcon name="copy" />
        复制行
      </button>
      <button type="button" role="menuitem" onClick={handleOpenRemote} disabled={!meta?.remoteWeb || Boolean(target.disableRemoteOpen)}>
        <MenuIcon name="external" />
        {remoteLabel}
      </button>
      {isWindows ? (
        <button type="button" role="menuitem" onClick={handleOpenExplorer}>
          <MenuIcon name="folder" />
          在 Explorer 中打开
        </button>
      ) : null}
    </div>
  )
}
