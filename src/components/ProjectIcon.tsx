import { useState } from 'react'
import './ProjectIcon.css'

const CJK_RE = /[\u3400-\u9FFF]/u
const MEANINGFUL_RE = /[\u3400-\u9FFFA-Za-z0-9]/u

const ICON_COLORS = ['#6366f1', '#8b5cf6', '#0ea5e9', '#06b6d4', '#10b981', '#f59e0b', '#f97316', '#ec4899'] as const

export function getProjectIconText(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'

  const firstMeaningful = trimmed.match(MEANINGFUL_RE)
  if (firstMeaningful && CJK_RE.test(firstMeaningful[0])) {
    return firstMeaningful[0]
  }

  const normalized = trimmed.replaceAll(/(?<prev>[a-z0-9])(?<next>[A-Z])/gu, '$<prev> $<next>')
  const words = normalized.match(/[A-Za-z0-9]+/gu)
  if (words && words.length > 0) {
    if (words.length === 1) return words[0][0].toUpperCase()
    return (words[0][0] + words[1][0]).toUpperCase()
  }

  const firstCjk = trimmed.match(CJK_RE)
  if (firstCjk) return firstCjk[0]

  return trimmed[0].toUpperCase()
}

function getIconColor(name: string): string {
  let hash = 0
  for (const ch of name) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 1_000_000_007
  }
  return ICON_COLORS[Math.abs(hash) % ICON_COLORS.length]
}

interface ProjectIconProps {
  name: string
  hasIcon?: boolean
}

export default function ProjectIcon({ name, hasIcon }: ProjectIconProps) {
  const [failedName, setFailedName] = useState<string | null>(null)
  const showImage = Boolean(hasIcon) && failedName !== name

  if (showImage) {
    return (
      <span className="project-icon project-icon-img" aria-hidden="true">
        <img src={`/api/project/icon?project=${encodeURIComponent(name)}`} alt="" onError={() => setFailedName(name)} />
      </span>
    )
  }

  const label = getProjectIconText(name)
  const isTwoChars = label.length > 1

  return (
    <span
      className={isTwoChars ? 'project-icon project-icon-badge compact' : 'project-icon project-icon-badge'}
      style={{ backgroundColor: getIconColor(name) }}
      aria-hidden="true"
    >
      {label}
    </span>
  )
}
