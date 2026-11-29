import { HttpError } from './errors.js'

const FORBIDDEN_REF = /[\s:?*[\\\p{Cc}]/u
const FORBIDDEN_BRANCH = /[\s~^:?*[\\\p{Cc}]/u
const REMOTE_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/u

function assertName(value: string | undefined, field: string, forbidden: RegExp): string {
  if (!value) throw new HttpError(400, `${field} is required`)
  const name = value.trim()
  if (
    name === '' ||
    name.startsWith('-') ||
    name === '@' ||
    name.includes('..') ||
    name.includes('@{') ||
    name.endsWith('/') ||
    name.endsWith('.') ||
    name.endsWith('.lock') ||
    forbidden.test(name)
  ) {
    throw new HttpError(400, `Invalid ${field}: ${value}`)
  }
  return name
}

/**
 * 校验用户提供的 revision（提交、标签、HEAD~1、origin/main 等）。
 * 允许 `~` / `^` 这类 rev-parse 语法，但禁止 `-` 开头和 `:`，避免参数/路径注入。
 */
export function assertRef(value: string | undefined, field = 'ref'): string {
  return assertName(value, field, FORBIDDEN_REF)
}

/** 校验分支/标签名，比 revision 更严格（不允许 `~` / `^`）。 */
export function assertBranch(value: string | undefined, field = 'branch'): string {
  return assertName(value, field, FORBIDDEN_BRANCH)
}

/** 校验 remote 名称，例如 origin、upstream。 */
export function assertRemote(value: string | undefined, field = 'remote'): string {
  if (!value) throw new HttpError(400, `${field} is required`)
  const remote = value.trim()
  if (remote.startsWith('-') || remote.includes('..') || remote.endsWith('/') || !REMOTE_NAME.test(remote)) {
    throw new HttpError(400, `Invalid ${field}: ${value}`)
  }
  return remote
}
