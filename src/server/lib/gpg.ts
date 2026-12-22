import { execa } from 'execa'

export interface GpgKey {
  keyid: string
  fingerprint: string
  uid: string
  algorithm: string
  length: number | null
  created: number | null
  expires: number | null
}

const ALGORITHMS: Record<string, string> = {
  '1': 'RSA',
  '2': 'RSA-E',
  '3': 'RSA-S',
  '16': 'ElGamal',
  '17': 'DSA',
  '18': 'ECDH',
  '19': 'ECDSA',
  '22': 'EdDSA',
}

function toNumber(value: string | undefined): number | null {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function listGpgKeys(): Promise<{ available: boolean; keys: GpgKey[]; message?: string }> {
  const result = await execa('gpg', ['--list-keys', '--with-colons', '--fixed-list-mode'], {
    reject: false,
    timeout: 15_000,
    windowsHide: true,
    stdin: 'ignore',
  })
  const exitCode = result.exitCode ?? 1
  if (exitCode !== 0) {
    return { available: false, keys: [], message: result.stderr.trim() || 'gpg is not available' }
  }

  const keys: GpgKey[] = []
  let current: GpgKey | null = null
  for (const line of (result.stdout ?? '').split('\n')) {
    const fields = line.split(':')
    switch (fields[0]) {
      case 'pub': {
        if (current) keys.push(current)
        const algorithm = fields[3] ?? ''
        current = {
          keyid: fields[4] ?? '',
          fingerprint: '',
          uid: '',
          algorithm: algorithm === '' ? 'unknown' : (ALGORITHMS[algorithm] ?? algorithm),
          length: toNumber(fields[2]),
          created: toNumber(fields[5]),
          expires: toNumber(fields[6]),
        }
        break
      }
      case 'fpr': {
        if (current && current.fingerprint === '') current.fingerprint = fields[9] ?? ''
        break
      }
      case 'uid': {
        if (current && current.uid === '') current.uid = fields[9] ?? ''
        break
      }
      default:
        break
    }
  }
  if (current) keys.push(current)
  return { available: true, keys }
}

export interface GpgCheckResult {
  usable: boolean
  reason?: 'no-binary' | 'no-secret-key' | 'signing-key-missing'
  format: string
  signingKey: string | null
  secretKeyCount: number
  message?: string
}

/** 从 gpg 输出中提取私钥 keyid 与 fingerprint（统一转大写便于比对） */
function parseSecretKeyIds(stdout: string): { keyids: string[]; fingerprints: string[] } {
  const keyids: string[] = []
  const fingerprints: string[] = []
  let inSec = false
  for (const line of stdout.split('\n')) {
    const fields = line.split(':')
    if (fields[0] === 'sec') {
      inSec = true
      const id = (fields[4] ?? '').trim().toUpperCase()
      if (id) keyids.push(id)
    } else if (fields[0] === 'fpr' && inSec) {
      const fpr = (fields[9] ?? '').trim().toUpperCase()
      if (fpr) fingerprints.push(fpr)
      inSec = false
    } else if (fields[0] === 'pub' || fields[0] === 'ssb') {
      inSec = false
    }
  }
  return { keyids, fingerprints }
}

/** 检查当前仓库是否具备可用的提交签名配置（支持 OpenPGP 私钥与 SSH 签名） */
export async function checkGpgSigning(cwd: string): Promise<GpgCheckResult> {
  const [formatRes, signingRes, programRes] = await Promise.all([
    execa('git', ['config', '--get', 'gpg.format'], { cwd, reject: false, timeout: 5000, windowsHide: true }),
    execa('git', ['config', '--get', 'user.signingkey'], { cwd, reject: false, timeout: 5000, windowsHide: true }),
    execa('git', ['config', '--get', 'gpg.program'], { cwd, reject: false, timeout: 5000, windowsHide: true }),
  ])

  const format = formatRes.exitCode === 0 ? formatRes.stdout.trim().toLowerCase() || 'openpgp' : 'openpgp'
  const signingKey = signingRes.exitCode === 0 ? signingRes.stdout.trim() || null : null
  const gpgProgram = programRes.exitCode === 0 && programRes.stdout.trim() ? programRes.stdout.trim() : 'gpg'

  if (format === 'ssh') {
    if (signingKey) {
      return { usable: true, format, signingKey, secretKeyCount: 1 }
    }
    return {
      usable: false,
      reason: 'no-secret-key',
      format,
      signingKey: null,
      secretKeyCount: 0,
      message: '已配置 SSH 签名（gpg.format=ssh），但未设置 user.signingkey，已取消勾选 GPG',
    }
  }

  const secRes = await execa(gpgProgram, ['--list-secret-keys', '--with-colons', '--fixed-list-mode'], {
    reject: false,
    timeout: 15_000,
    windowsHide: true,
    stdin: 'ignore',
  }).catch(() => null)

  if (!secRes || (secRes.exitCode ?? 1) !== 0) {
    return {
      usable: false,
      reason: 'no-binary',
      format,
      signingKey,
      secretKeyCount: 0,
      message: `未检测到可用的 GPG 程序（${gpgProgram}），无法启用签名，已取消勾选`,
    }
  }

  const { keyids, fingerprints } = parseSecretKeyIds(secRes.stdout ?? '')
  if (keyids.length === 0) {
    return {
      usable: false,
      reason: 'no-secret-key',
      format,
      signingKey,
      secretKeyCount: 0,
      message: '当前环境没有可用的 GPG 私钥（--list-secret-keys 为空），无法启用签名，已取消勾选',
    }
  }

  if (signingKey) {
    const normalized = signingKey.replace(/^0x/iu, '').replace(/!$/u, '').toUpperCase()
    const matched =
      keyids.some((id) => id === normalized || id.endsWith(normalized) || normalized.endsWith(id)) ||
      fingerprints.some((fpr) => fpr === normalized || fpr.endsWith(normalized))
    if (!matched) {
      return {
        usable: false,
        reason: 'signing-key-missing',
        format,
        signingKey,
        secretKeyCount: keyids.length,
        message: `未找到 user.signingkey 对应的本地 GPG 私钥（${signingKey}），已取消勾选`,
      }
    }
  }

  return { usable: true, format, signingKey, secretKeyCount: keyids.length }
}
