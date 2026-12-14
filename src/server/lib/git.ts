import { execa } from 'execa'
import { recordCommand } from './command-log.js'

export interface GitResult {
  command: string
  stdout: string
  stderr: string
  exitCode: number
}

export interface GitRunOptions {
  cwd: string
  timeout?: number
  input?: string
  env?: NodeJS.ProcessEnv
  allowFailure?: boolean
}

export class GitError extends Error {
  command: string
  stdout: string
  stderr: string
  exitCode: number

  constructor(command: string, stdout: string, stderr: string, exitCode: number) {
    super(stderr.trim() || stdout.trim() || `git exited with code ${exitCode}`)
    this.name = 'GitError'
    this.command = command
    this.stdout = stdout
    this.stderr = stderr
    this.exitCode = exitCode
  }

  toJSON() {
    return {
      message: this.message,
      command: this.command,
      stdout: this.stdout,
      stderr: this.stderr,
      exitCode: this.exitCode,
    }
  }
}

function formatCommand(args: string[]): string {
  return ['git', ...args].map((part) => (part.includes(' ') || part === '' ? JSON.stringify(part) : part)).join(' ')
}

export async function runGit(args: string[], options: GitRunOptions): Promise<GitResult> {
  const { cwd, timeout = 30_000, input, env, allowFailure = false } = options
  const command = formatCommand(args)
  const startedAt = Date.now()
  const result = await execa('git', args, {
    cwd,
    timeout,
    reject: false,
    stripFinalNewline: false,
    windowsHide: true,
    input: input ?? '',
    env: env ?? process.env,
  }).catch((error: unknown) => {
    recordCommand({
      time: new Date().toISOString(),
      command,
      args,
      cwd,
      exitCode: -1,
      durationMs: Date.now() - startedAt,
    })
    throw error
  })
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  const exitCode = result.exitCode ?? 0
  recordCommand({
    time: new Date().toISOString(),
    command,
    args,
    cwd,
    exitCode,
    durationMs: Date.now() - startedAt,
  })
  if (exitCode !== 0 && !allowFailure) {
    throw new GitError(command, stdout, stderr, exitCode)
  }
  return { command, stdout, stderr, exitCode }
}
