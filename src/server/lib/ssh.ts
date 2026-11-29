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

export async function sshAdd(args: string[], env: NodeJS.ProcessEnv = process.env) {
  const result = await execa('ssh-add', args, {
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
    // Windows 的 ssh-agent 是系统服务，没有 SSH_AUTH_SOCK。
    await execa('sc', ['start', 'ssh-agent'], { reject: false, timeout: SSH_TIMEOUT, windowsHide: true })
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
