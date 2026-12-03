import os from 'node:os'
import path from 'node:path'

export interface GitEnvEntry {
  key: string
  value: string
  defaultValue: string
  isSet: boolean
  singleUse?: boolean
  description: string
}

export const SINGLE_USE_GIT_ENV_KEYS = new Set(['GIT_AUTHOR_DATE', 'GIT_COMMITTER_DATE'])

export function clearSingleUseGitEnv(): void {
  for (const key of SINGLE_USE_GIT_ENV_KEYS) {
    Reflect.deleteProperty(process.env, key)
  }
}

interface KnownGitEnvSpec {
  key: string
  description: string
  defaultValue: (repoPath: string) => string
}

const KNOWN_GIT_ENV_VARS: KnownGitEnvSpec[] = [
  { key: 'GIT_DIR', description: 'Git 仓库元数据目录路径', defaultValue: (repoPath) => path.join(repoPath, '.git') },
  { key: 'GIT_WORK_TREE', description: '工作区根目录路径', defaultValue: (repoPath) => repoPath },
  { key: 'GIT_INDEX_FILE', description: '暂存区索引文件路径', defaultValue: (repoPath) => path.join(repoPath, '.git', 'index') },
  { key: 'GIT_OBJECT_DIRECTORY', description: 'Git 对象数据库目录路径', defaultValue: (repoPath) => path.join(repoPath, '.git', 'objects') },
  { key: 'GIT_SSH_COMMAND', description: '自定义 SSH 执行命令', defaultValue: () => 'ssh' },
  { key: 'GIT_SSL_NO_VERIFY', description: '是否跳过 HTTPS SSL 证书校验（1 为跳过）', defaultValue: () => '0' },
  { key: 'GIT_ASKPASS', description: '非交互式凭据提示程序路径', defaultValue: () => '系统默认凭据管理器' },
  { key: 'GIT_TRACE', description: '输出 Git 调试跟踪日志（1/2/文件路径）', defaultValue: () => '0' },
  { key: 'GIT_CURL_VERBOSE', description: '输出 HTTP/CURL 详细通信日志（1 为开启）', defaultValue: () => '0' },
  { key: 'GIT_TRACE_PACKET', description: '输出网络协议数据包跟踪日志', defaultValue: () => '0' },
  { key: 'GIT_CONFIG_GLOBAL', description: '覆盖全局 Git 配置文件路径', defaultValue: () => path.join(os.homedir(), '.gitconfig') },
  { key: 'GIT_CONFIG_SYSTEM', description: '覆盖系统级 Git 配置文件路径', defaultValue: () => '系统默认 /etc/gitconfig' },
  { key: 'GIT_CONFIG_NOSYSTEM', description: '忽略系统级 Git 配置文件（1 为忽略）', defaultValue: () => '0' },
  { key: 'GIT_AUTHOR_NAME', description: '覆盖提交作者名称', defaultValue: () => '使用 user.name' },
  { key: 'GIT_AUTHOR_EMAIL', description: '覆盖提交作者邮箱', defaultValue: () => '使用 user.email' },
  { key: 'GIT_AUTHOR_DATE', description: '覆盖提交作者时间', defaultValue: () => '当前时间' },
  { key: 'GIT_COMMITTER_NAME', description: '覆盖提交者名称', defaultValue: () => '使用 user.name' },
  { key: 'GIT_COMMITTER_EMAIL', description: '覆盖提交者邮箱', defaultValue: () => '使用 user.email' },
  { key: 'GIT_COMMITTER_DATE', description: '覆盖提交者时间', defaultValue: () => '当前时间' },
  { key: 'GIT_TERMINAL_PROMPT', description: '是否允许终端交互提示（0 为禁用）', defaultValue: () => '1' },
  { key: 'GIT_EDITOR', description: '提交说明等文本编辑器命令', defaultValue: () => '使用 core.editor' },
  { key: 'GIT_PAGER', description: '分页查看器命令', defaultValue: () => '使用 core.pager' },
  { key: 'GIT_OPTIONAL_LOCKS', description: '只读命令是否获取可选锁（0 为禁用）', defaultValue: () => '1' },
  { key: 'GIT_EXEC_PATH', description: 'Git 子命令可执行文件目录', defaultValue: () => 'Git 内置默认路径' },
  { key: 'GIT_CEILING_DIRECTORIES', description: '向上查找 .git 的停止目录列表', defaultValue: () => '无限制' },
  { key: 'GIT_LFS_SKIP_SMUDGE', description: '检出时跳过 Git LFS 大文件下载（1 为跳过）', defaultValue: () => '0' },
]

export function listGitEnvEntries(repoPath: string): GitEnvEntry[] {
  const knownKeys = new Set(KNOWN_GIT_ENV_VARS.map((spec) => spec.key))
  const entries: GitEnvEntry[] = KNOWN_GIT_ENV_VARS.map((spec) => {
    const raw = process.env[spec.key]
    const isSet = typeof raw === 'string'
    const defaultValue = spec.defaultValue(repoPath)
    return {
      key: spec.key,
      value: isSet ? raw : defaultValue,
      defaultValue,
      isSet,
      singleUse: SINGLE_USE_GIT_ENV_KEYS.has(spec.key),
      description: spec.description,
    }
  })

  for (const [key, raw] of Object.entries(process.env)) {
    if (!key.startsWith('GIT_') || knownKeys.has(key) || typeof raw !== 'string') continue
    entries.push({
      key,
      value: raw,
      defaultValue: '',
      isSet: true,
      description: '当前进程环境中的自定义 Git 变量',
    })
  }

  return entries
}
