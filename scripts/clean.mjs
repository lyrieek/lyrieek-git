import fs from 'node:fs'
import path from 'node:path'

for (const arg of process.argv.slice(2)) {
  const target = path.resolve(process.cwd(), arg)
  fs.rmSync(target, { recursive: true, force: true })
  console.log(`[clean] ${path.relative(process.cwd(), target) || target}`)
}
