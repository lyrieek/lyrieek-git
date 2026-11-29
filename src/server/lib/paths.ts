import path from 'node:path'

export class PathError extends Error {
  rel: string

  constructor(rel: string) {
    super(`Path escapes project root: ${rel}`)
    this.name = 'PathError'
    this.rel = rel
  }
}

export function resolveSafe(base: string, rel = '.'): string {
  const resolvedBase = path.resolve(base)
  const resolved = path.resolve(resolvedBase, rel)
  if (resolved !== resolvedBase && !resolved.startsWith(resolvedBase + path.sep)) {
    throw new PathError(rel)
  }
  return resolved
}
