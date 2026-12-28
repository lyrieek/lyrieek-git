import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execa } from 'execa'
import { HttpError } from './errors.js'
import { settingsHome } from './settings.js'

export interface SshAgentState {
  sock: string
  pid?: string
}

export interface SshState {
  agent?: SshAgentState
  keyPath?: string
}

export interface SshKey {
  bits: number | null
  fingerprint: string
  comment: string
  type: string
}

const KEY_DIR = path.join(os.homedir(), '.ssh')
const SSH_TIMEOUT = 15_000

function stateFile(): string {
  return path.join(settingsHome(), 'ssh.json')
}

export function loadSshState(): SshState {
  const file = stateFile()
  if (!fs.existsSync(file)) return {}
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) return {}
    const record = parsed as Record<string, unknown>
    const state: SshState = {}
    if (typeof record.keyPath === 'string' && record.keyPath !== '') state.keyPath = record.keyPath
    if (typeof record.agent === 'object' && record.agent !== null) {
      const agent = record.agent as Record<string, unknown>
      if (typeof agent.sock === 'string' && agent.sock !== '') {
        state.agent = { sock: agent.sock }
        if (typeof agent.pid === 'string' && agent.pid !== '') state.agent.pid = agent.pid
      }
    }
    return state
  } catch {
    return {}
  }
}

export function saveSshState(state: SshState): void {
  const file = stateFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

export function keyDir(): string {
  return KEY_DIR
}

const NON_KEY_FILES = new Set(['config', 'known_hosts', 'known_hosts.old', 'authorized_keys', 'authorized_keys2', 'environment'])

/** 枚举 ~/.ssh 目录下候选私钥文件（仅返回顶层普通文件，排除 .pub 与常见元数据文件）。 */
export function listAvailableSshKeys(): string[] {
  if (!fs.existsSync(KEY_DIR)) return []
  try {
    return fs
      .readdirSync(KEY_DIR, { withFileTypes: true })
      .filter((entry) => {
        if (!entry.isFile()) return false
        const name = entry.name
        if (name.startsWith('.') || name.endsWith('.pub')) return false
        if (NON_KEY_FILES.has(name.toLowerCase())) return false
        return true
      })
      .map((entry) => path.join(KEY_DIR, entry.name))
      .toSorted((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

/** 私钥路径只允许位于 ~/.ssh 内，且必须指向真实文件。 */
export function resolveKeyPath(input: string): string {
  if (input.startsWith('~') && !input.startsWith('~/') && input !== '~') {
    throw new HttpError(400, 'Only ~/ paths are supported')
  }
  const expanded = input.startsWith('~') ? path.join(os.homedir(), input.slice(1)) : input
  let real = ''
  try {
    real = fs.realpathSync(path.resolve(expanded))
  } catch {
    throw new HttpError(404, `Key not found: ${input}`)
  }
  let allowed = KEY_DIR
  try {
    allowed = fs.realpathSync(KEY_DIR)
  } catch {
    // ~/.ssh may not exist yet; keep the unresolved path for the prefix check.
  }
  if (real !== allowed && !real.startsWith(allowed + path.sep)) {
    throw new HttpError(400, 'Private key must live under ~/.ssh')
  }
  if (!fs.statSync(real).isFile()) throw new HttpError(400, 'Private key must be a regular file')
  return real
}

function withAgent(agent: SshAgentState): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, SSH_AUTH_SOCK: agent.sock }
  if (agent.pid) env.SSH_AGENT_PID = agent.pid
  return env
}

function resolveSshBinary(name: 'ssh-add' | 'ssh', env: NodeJS.ProcessEnv = process.env): string {
  // Windows 下若未设置 SSH_AUTH_SOCK，优先使用系统自带 OpenSSH（对接 ssh-agent 服务），
  // 避免在 Git Bash 等环境中误调用 MSYS2 版 ssh-add/ssh 而报 "Could not open a connection to your authentication agent."。
  if (process.platform === 'win32' && !env.SSH_AUTH_SOCK) {
    const winBin = path.join(process.env.SystemRoot || String.raw`C:\Windows`, 'System32', 'OpenSSH', `${name}.exe`)
    if (fs.existsSync(winBin)) return winBin
  }
  return name
}

export async function sshAdd(args: string[], env: NodeJS.ProcessEnv = process.env) {
  const bin = resolveSshBinary('ssh-add', env)
  const result = await execa(bin, args, {
    reject: false,
    timeout: SSH_TIMEOUT,
    windowsHide: true,
    stdin: 'ignore',
    env,
  })
  return {
    exitCode: result.exitCode ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

function parseAgentEnv(output: string): SshAgentState | null {
  const sock = /^SSH_AUTH_SOCK=(?<sock>[^;\r\n]+);/mu.exec(output)?.groups?.sock
  const pid = /^SSH_AGENT_PID=(?<pid>[^;\r\n]+);/mu.exec(output)?.groups?.pid
  if (!sock) return null
  return pid ? { sock, pid } : { sock }
}

export async function ensureAgent(): Promise<{ env: NodeJS.ProcessEnv; started: boolean }> {
  if (process.platform === 'win32') {
    // 若已继承 SSH_AUTH_SOCK（例如 Git Bash / MSYS2 agent），直接沿用；否则尝试拉起 Windows ssh-agent 系统服务。
    if (!process.env.SSH_AUTH_SOCK) {
      await execa('sc', ['start', 'ssh-agent'], { reject: false, timeout: SSH_TIMEOUT, windowsHide: true })
    }
    return { env: process.env, started: false }
  }

  const state = loadSshState()
  if (state.agent?.sock && fs.existsSync(state.agent.sock)) {
    const env = withAgent(state.agent)
    const probe = await sshAdd(['-l'], env)
    if (probe.exitCode === 0 || probe.exitCode === 1) return { env, started: false }
  }

  const result = await execa('ssh-agent', ['-s'], { reject: false, timeout: SSH_TIMEOUT, windowsHide: true })
  const exitCode = result.exitCode ?? 1
  if (exitCode !== 0) {
    throw new HttpError(500, result.stderr.trim() || 'Failed to start ssh-agent')
  }
  const agent = parseAgentEnv(result.stdout ?? '')
  if (!agent) throw new HttpError(500, 'ssh-agent did not report SSH_AUTH_SOCK')
  saveSshState({ ...state, agent })
  return { env: withAgent(agent), started: true }
}

export function parseSshKeys(output: string): SshKey[] {
  return output
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const match = /^(?<bits>\d+)\s+(?<fingerprint>\S+)\s+(?<comment>.*?)\s+\((?<type>[^)]+)\)$/u.exec(line)
      if (!match?.groups) return { bits: null, fingerprint: '', comment: line, type: '' }
      return {
        bits: Number(match.groups.bits),
        fingerprint: match.groups.fingerprint,
        comment: match.groups.comment,
        type: match.groups.type,
      }
    })
}

export interface SshGithubTestResult {
  connected: boolean
  host: string
  exitCode: number
  username: string | null
  message: string
}

/** 测试与 github.com 的 SSH 握手连通性（GitHub 认证成功也会返回 exitCode=1）。 */
export async function testGithubSsh(): Promise<SshGithubTestResult> {
  const { env } = await ensureAgent()
  const state = loadSshState()
  const args = ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=10']
  if (state.keyPath && fs.existsSync(state.keyPath)) {
    args.push('-i', state.keyPath)
  }
  args.push('git@github.com')

  const bin = resolveSshBinary('ssh', env)
  const result = await execa(bin, args, {
    reject: false,
    timeout: SSH_TIMEOUT,
    windowsHide: true,
    stdin: 'ignore',
    env,
  })
  const exitCode = result.exitCode ?? 1
  const combined = [result.stdout ?? '', result.stderr ?? '']
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join('\n')
  const connected = /successfully authenticated/iu.test(combined)
  const username = /Hi\s+(?<user>[^!\s]+)!/u.exec(combined)?.groups?.user ?? null
  return {
    connected,
    host: 'github.com',
    exitCode,
    username,
    message: combined || (connected ? 'Authenticated to github.com' : `ssh exited with code ${exitCode}`),
  }
}
