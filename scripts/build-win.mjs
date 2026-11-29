import fs from 'node:fs'
import path from 'node:path'
import { rolldown } from 'rolldown'

const root = path.resolve(import.meta.dirname, '..')
const clientDir = path.join(root, 'dist', 'client')
const outDir = path.join(root, 'dist', 'win')

const NODE_BUILTINS = [
  'assert', 'async_hooks', 'buffer', 'child_process', 'crypto', 'diagnostics_channel',
  'dns', 'events', 'fs', 'fs/promises', 'http', 'http2', 'https', 'module', 'net',
  'os', 'path', 'perf_hooks', 'process', 'querystring', 'readline', 'stream',
  'string_decoder', 'timers', 'timers/promises', 'tls', 'tty', 'url', 'util',
  'v8', 'vm', 'worker_threads', 'zlib',
]
const builtinSet = new Set(NODE_BUILTINS.flatMap((m) => [m, `node:${m}`]))

function isExternal(id) {
  if (builtinSet.has(id)) return true
  if (id.startsWith('node:')) return true
  return false
}

function copyRecursive(src, dest) {
  const stat = fs.statSync(src)
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true })
    for (const name of fs.readdirSync(src)) {
      copyRecursive(path.join(src, name), path.join(dest, name))
    }
    return
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
}

if (!fs.existsSync(clientDir)) {
  throw new Error(`Missing ${clientDir}. Run build-base first.`)
}

fs.mkdirSync(outDir, { recursive: true })

const bundle = await rolldown({
  input: path.join(root, 'src/server/index.ts'),
  platform: 'node',
  external: isExternal,
  tsconfig: path.join(root, 'tsconfig.node.json'),
  plugins: [
    {
      name: 'vite-devtools-stub',
      resolveId(id) {
        if (id.startsWith('@vitejs/devtools')) return '\0vite-devtools-stub'
        return null
      },
      load(id) {
        if (id === '\0vite-devtools-stub') {
          return 'export function isDevToolsEnabled(){return false}\nexport function normalizeDevToolsConfig(){return null}\nexport default null\n'
        }
        return null
      },
    },
  ],
  resolve: {
    conditionNames: ['node', 'import', 'default'],
    mainFields: ['module', 'main'],
    extensions: ['.ts', '.tsx', '.mts', '.mjs', '.js', '.json'],
  },
})
await bundle.write({
  file: path.join(outDir, 'server.mjs'),
  format: 'esm',
  sourcemap: false,
  codeSplitting: false,
})
await bundle.close()

const serverFile = path.join(outDir, 'server.mjs')
const serverCode = fs.readFileSync(serverFile, 'utf8')
if (!serverCode.startsWith('#!')) {
  fs.writeFileSync(serverFile, `#!/usr/bin/env node\n${serverCode}`)
}

const clientRoot = fs.existsSync(path.join(clientDir, 'index.html'))
  ? clientDir
  : fs.existsSync(path.join(clientDir, 'client', 'index.html'))
    ? path.join(clientDir, 'client')
    : null
if (!clientRoot) {
  throw new Error(`Missing client index.html under ${clientDir}. Run build-base first.`)
}

for (const name of fs.readdirSync(clientRoot)) {
  copyRecursive(path.join(clientRoot, name), path.join(outDir, name))
}

const viteConfig = {
  base: '/',
  root: '.',
  build: { assetsDir: 'assets', outDir: '.' },
  fastify: { outDirs: { client: '.', ssr: '.ssr-unused' }, entryPaths: {} },
}
fs.writeFileSync(path.join(outDir, 'vite.config.json'), JSON.stringify(viteConfig, null, 2))

fs.writeFileSync(
  path.join(outDir, 'package.json'),
  JSON.stringify({ name: 'lyrieek-git', private: true, type: 'module' }, null, 2),
)

fs.writeFileSync(
  path.join(outDir, 'start.cmd'),
  '@echo off\r\ncd /d "%~dp0"\r\nnode server.mjs\r\npause\r\n',
)

console.log(`[build-win] wrote ${path.relative(root, outDir)}`)
