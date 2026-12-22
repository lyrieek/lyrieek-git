import type { BranchSpaceReport } from '../../types'
import { formatBytes } from '../StatusBar'

export type TimelineWindow = 'all' | '7d' | '30d' | '90d'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatShortDateTime(iso: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ')
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatShortDate(ts: number): string {
  if (!Number.isFinite(ts)) return '—'
  const date = new Date(ts)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function formatDurationSpan(ms: number): string {
  if (ms <= 0) return '< 1 分钟'
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} 分钟`
  const totalHours = Math.floor(totalMinutes / 60)
  if (totalHours < 24) {
    const mins = totalMinutes % 60
    return mins > 0 ? `${totalHours} 小时 ${mins} 分` : `${totalHours} 小时`
  }
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  if (days < 30) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`
  const months = Math.floor(days / 30)
  const remDays = days % 30
  if (months < 12) return remDays > 0 ? `${months} 个月 ${remDays} 天` : `${months} 个月`
  const years = Math.floor(months / 12)
  const remMonths = months % 12
  return remMonths > 0 ? `${years} 年 ${remMonths} 个月` : `${years} 年`
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.floor((Date.now() - ts) / 1000)
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay} 天前`
  const diffMonth = Math.floor(diffDay / 30)
  if (diffMonth < 12) return `${diffMonth} 个月前`
  return `${Math.floor(diffDay / 365)} 年前`
}

export function formatSpaceSummary(space: BranchSpaceReport): string {
  const base = `.git ${formatBytes(space.gitBytesBefore)} → ${formatBytes(space.gitBytesAfter)}，释放 ${formatBytes(space.freedBytes)}`
  return space.freedBytes === 0 ? `${base}（对象仍被引用或待 git gc 回收）` : base
}
