export interface RemoteWebInfo {
  provider: 'github' | 'gitlab'
  label: 'GitHub' | 'GitLab'
  baseUrl: string
}

const SCP_RE = /^(?:[^@]+@)?(?<host>[^:]+):(?<repo>.+)$/u

export function parseRemoteWebUrl(rawUrl: string): RemoteWebInfo | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  let protocol = 'https:'
  let host = ''
  let repoPath = ''

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('ssh://')) {
    try {
      const parsed = new URL(trimmed)
      protocol = parsed.protocol === 'http:' ? 'http:' : 'https:'
      host = parsed.hostname
      repoPath = parsed.pathname.replace(/^\/+/u, '')
    } catch {
      return null
    }
  } else {
    const match = SCP_RE.exec(trimmed)
    if (!match?.groups) return null
    host = match.groups.host
    repoPath = match.groups.repo.replace(/^\/+/u, '')
  }

  repoPath = repoPath.replace(/\.git$/u, '').replace(/\/+$/u, '')
  if (!host || !repoPath) return null

  const lowerHost = host.toLowerCase()
  if (lowerHost.includes('github')) {
    return { provider: 'github', label: 'GitHub', baseUrl: `${protocol}//${host}/${repoPath}` }
  }
  if (lowerHost.includes('gitlab')) {
    return { provider: 'gitlab', label: 'GitLab', baseUrl: `${protocol}//${host}/${repoPath}` }
  }
  return null
}
