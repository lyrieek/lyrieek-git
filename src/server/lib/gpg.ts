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
