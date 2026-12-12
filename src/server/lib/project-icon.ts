import fs from 'node:fs/promises'
import path from 'node:path'

const COMMON_ICON_PATHS = [
  'public/favicon.svg',
  'public/favicon.png',
  'public/favicon.ico',
  'public/icon.svg',
  'public/icon.png',
  'public/logo.svg',
  'public/logo.png',
  'client/public/favicon.svg',
  'client/public/favicon.png',
  'client/public/favicon.ico',
  'web/public/favicon.svg',
  'web/public/favicon.png',
  'web/public/favicon.ico',
  'app/favicon.ico',
  'app/icon.svg',
  'app/icon.png',
  'src/app/favicon.ico',
  'src/app/icon.svg',
  'src/app/icon.png',
  'src/assets/logo.svg',
  'src/assets/logo.png',
  'src/assets/favicon.svg',
  'assets/icon.svg',
  'assets/icon.png',
  'assets/logo.svg',
  'assets/logo.png',
  'static/favicon.svg',
  'static/favicon.png',
  'static/favicon.ico',
  'docs/public/favicon.svg',
  'favicon.svg',
  'favicon.png',
  'favicon.ico',
  'icon.svg',
  'icon.png',
  'logo.svg',
  'logo.png',
] as const

const MIME_BY_EXT: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
}

export async function findProjectIcon(projectPath: string): Promise<{ filePath: string; contentType: string } | null> {
  for (const rel of COMMON_ICON_PATHS) {
    const filePath = path.join(projectPath, rel)
    const stat = await fs.stat(filePath).catch(() => null)
    if (stat?.isFile()) {
      const ext = path.extname(filePath).toLowerCase()
      return {
        filePath,
        contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      }
    }
  }
  return null
}
