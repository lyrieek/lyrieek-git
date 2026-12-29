import * as api from '../../api'

export type CommandParamType = 'text' | 'textarea' | 'boolean' | 'number' | 'select' | 'commit' | 'branch' | 'remote' | 'stash'

export type CommandValue = string | number | boolean
export type CommandValues = Record<string, CommandValue>

export interface CommandParamOption {
  value: string
  label: string
}

export interface CommandParamDef {
  name: string
  label: string
  type: CommandParamType
  required?: boolean
  placeholder?: string
  description?: string
  defaultValue?: CommandValue
  options?: CommandParamOption[]
  min?: number
  includeRemotes?: boolean
  allowEmpty?: boolean
  emptyLabel?: string
  hiddenWhen?: (values: CommandValues) => boolean
  disabledWhen?: (values: CommandValues) => boolean
}

export type CommandCategory = '提交' | '分支' | '暂存' | '远端'

export interface CommandDef {
  id: string
  title: string
  category: CommandCategory
  apiMethod: 'GET' | 'POST'
  apiPath: string
  summary: string
  keywords: string[]
  danger?: boolean
  params: CommandParamDef[]
  buildCommand: (values: CommandValues) => string
  execute: (project: string, values: CommandValues) => Promise<unknown>
}

function asString(value: CommandValue | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function asBool(value: CommandValue | undefined): boolean {
  return value === true
}

function asPositiveInt(value: CommandValue | undefined): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Math.trunc(Number(value))
    if (Number.isInteger(parsed) && parsed >= 1) return parsed
  }
  return null
}

function quoteArg(value: string): string {
  if (value === '') return '""'
  if (/[\s"'$`\\]/u.test(value)) {
    return JSON.stringify(value)
  }
  return value
}

function parsePaths(raw: string): string[] {
  return raw
    .split(/[\n,]+/u)
    .map((item) => item.trim())
    .filter(Boolean)
}

function buildRemoteArgs(base: string[], values: CommandValues): string[] {
  const args = [...base]
  const remote = asString(values.remote)
  const branch = asString(values.branch)
  if (remote) {
    args.push(quoteArg(remote))
    if (branch) args.push(quoteArg(branch))
  }
  return args
}

export function getInitialValues(command: CommandDef): CommandValues {
  const values: CommandValues = {}
  for (const param of command.params) {
    if (Object.hasOwn(param, 'defaultValue')) {
      values[param.name] = param.defaultValue!
    } else if (param.type === 'boolean') {
      values[param.name] = false
    } else if (param.type === 'select' && param.options && param.options.length > 0) {
      values[param.name] = param.options[0].value
    } else {
      values[param.name] = ''
    }
  }
  return values
}

export function formatCommandDisplayRef(ref: string): string {
  return /^[0-9a-f]{40}$/iu.test(ref) ? ref.slice(0, 7) : ref
}

export const COMMAND_REGISTRY: CommandDef[] = [
  {
    id: 'cherry-pick',
    title: '遴选提交 (Cherry-pick)',
    category: '提交',
    apiMethod: 'POST',
    apiPath: '/api/commit/cherry-pick',
    summary: '将指定提交的改动应用到当前分支，支持 -x、--no-commit、-m 及进行中控制',
    keywords: ['cherry-pick', 'cherry', 'pick', '遴选', '拣选', 'commit'],
    params: [
      {
        name: 'mode',
        label: '操作模式',
        type: 'select',
        defaultValue: 'apply',
        options: [
          { value: 'apply', label: '应用指定提交' },
          { value: 'continue', label: '继续 (--continue)' },
          { value: 'skip', label: '跳过当前 (--skip)' },
          { value: 'abort', label: '中止 (--abort)' },
        ],
      },
      {
        name: 'ref',
        label: '目标提交 (Commit Hash)',
        type: 'commit',
        required: true,
        placeholder: '选择或输入 Commit Hash / 引用…',
        hiddenWhen: (v) => asString(v.mode) !== 'apply',
      },
      {
        name: 'recordOrigin',
        label: '记录来源提交信息 (-x)',
        type: 'boolean',
        defaultValue: false,
        description: '在提交说明末尾附加 (cherry picked from commit <hash>)',
        hiddenWhen: (v) => asString(v.mode) !== 'apply',
        disabledWhen: (v) => asBool(v.noCommit),
      },
      {
        name: 'noCommit',
        label: '仅应用改动，不自动提交 (--no-commit)',
        type: 'boolean',
        defaultValue: false,
        hiddenWhen: (v) => asString(v.mode) !== 'apply',
      },
      {
        name: 'mainline',
        label: '主线父提交编号 (-m)',
        type: 'number',
        min: 1,
        placeholder: '合并提交时填写，如 1',
        description: '仅在遴选合并提交（多个父提交）时需要',
        hiddenWhen: (v) => asString(v.mode) !== 'apply',
      },
    ],
    buildCommand: (v) => {
      const mode = asString(v.mode) || 'apply'
      if (mode === 'continue') return 'git cherry-pick --continue'
      if (mode === 'skip') return 'git cherry-pick --skip'
      if (mode === 'abort') return 'git cherry-pick --abort'
      const args = ['git', 'cherry-pick']
      if (asBool(v.noCommit)) args.push('--no-commit')
      if (asBool(v.recordOrigin) && !asBool(v.noCommit)) args.push('-x')
      const mainline = asPositiveInt(v.mainline)
      if (mainline !== null) args.push('-m', String(mainline))
      const ref = asString(v.ref)
      args.push(ref ? quoteArg(formatCommandDisplayRef(ref)) : '<commit>')
      return args.join(' ')
    },
    execute: (project, v) => {
      const mode = asString(v.mode) || 'apply'
      if (mode === 'continue') return api.cherryPickCommit(project, { continue: true })
      if (mode === 'skip') return api.cherryPickCommit(project, { skip: true })
      if (mode === 'abort') return api.cherryPickCommit(project, { abort: true })
      const mainline = asPositiveInt(v.mainline)
      return api.cherryPickCommit(project, {
        ref: asString(v.ref),
        noCommit: asBool(v.noCommit),
        recordOrigin: !asBool(v.noCommit) && asBool(v.recordOrigin),
        ...(mainline === null ? {} : { mainline }),
      })
    },
  },
  {
    id: 'commit',
    title: '创建提交 (Commit)',
    category: '提交',
    apiMethod: 'POST',
    apiPath: '/api/commit',
    summary: '提交当前暂存区的改动，支持 GPG、Sign-off、Amend 等选项',
    keywords: ['commit', '提交', 'amend', 'signoff', 'gpg'],
    params: [
      { name: 'message', label: '提交信息', type: 'textarea', required: true, placeholder: '输入 commit message…' },
      { name: 'signOff', label: 'Sign-off (-s)', type: 'boolean', defaultValue: false },
      { name: 'gpg', label: 'GPG 签名 (-S)', type: 'boolean', defaultValue: false },
      { name: 'amend', label: '修正上次提交 (--amend)', type: 'boolean', defaultValue: false },
      { name: 'allowEmpty', label: '允许空提交 (--allow-empty)', type: 'boolean', defaultValue: false },
      { name: 'noVerify', label: '跳过 hooks (--no-verify)', type: 'boolean', defaultValue: false },
    ],
    buildCommand: (v) => {
      const args = ['git', 'commit']
      if (asBool(v.gpg)) args.push('-S')
      if (asBool(v.signOff)) args.push('-s')
      if (asBool(v.amend)) args.push('--amend')
      if (asBool(v.allowEmpty)) args.push('--allow-empty')
      if (asBool(v.noVerify)) args.push('--no-verify')
      const msg = asString(v.message)
      args.push('-m', msg ? quoteArg(msg) : '"<message>"')
      return args.join(' ')
    },
    execute: (project, v) =>
      api.commitChanges(project, asString(v.message), asBool(v.signOff), asBool(v.gpg), {
        amend: asBool(v.amend),
        allowEmpty: asBool(v.allowEmpty),
        noVerify: asBool(v.noVerify),
      }),
  },
  {
    id: 'reset',
    title: '重置 HEAD (Reset)',
    category: '提交',
    apiMethod: 'POST',
    apiPath: '/api/reset',
    summary: '将当前分支重置到指定提交（soft / mixed / hard）',
    keywords: ['reset', '回退', '重置', 'hard', 'soft', 'mixed'],
    danger: true,
    params: [
      {
        name: 'mode',
        label: '重置模式',
        type: 'select',
        defaultValue: 'soft',
        options: [
          { value: 'soft', label: '软回退 (--soft，保留暂存区)' },
          { value: 'mixed', label: '混合回退 (--mixed，保留工作区)' },
          { value: 'hard', label: '硬回退 (--hard，丢弃改动)' },
        ],
      },
      { name: 'ref', label: '目标提交 (Commit Hash)', type: 'commit', required: true, placeholder: '选择目标提交…' },
    ],
    buildCommand: (v) => {
      const mode = asString(v.mode) || 'soft'
      const ref = asString(v.ref)
      return `git reset --${mode} ${ref ? quoteArg(formatCommandDisplayRef(ref)) : '<commit>'}`
    },
    execute: (project, v) => api.resetTo(project, (asString(v.mode) || 'soft') as 'soft' | 'mixed' | 'hard', asString(v.ref)),
  },
  {
    id: 'show',
    title: '查看提交或文件 (Show)',
    category: '提交',
    apiMethod: 'GET',
    apiPath: '/api/show',
    summary: '查看指定提交的详情，或某个提交下指定文件的内容',
    keywords: ['show', '查看', '详情', 'blob', 'commit'],
    params: [
      { name: 'ref', label: '提交 (Commit Hash)', type: 'commit', required: true, placeholder: '选择提交…' },
      { name: 'path', label: '文件路径（可选）', type: 'text', placeholder: '例如 src/App.tsx' },
    ],
    buildCommand: (v) => {
      const ref = asString(v.ref) ? formatCommandDisplayRef(asString(v.ref)) : '<commit>'
      const filePath = asString(v.path)
      return filePath ? `git show --no-color ${quoteArg(`${ref}:${filePath}`)}` : `git show --no-color ${quoteArg(ref)}`
    },
    execute: (project, v) => api.fetchShow(project, asString(v.ref), asString(v.path)),
  },
  {
    id: 'branch-switch',
    title: '切换分支 (Switch)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '切换到指定本地分支',
    keywords: ['switch', 'checkout', 'branch', '切换', '分支'],
    params: [{ name: 'name', label: '目标分支', type: 'branch', required: true }],
    buildCommand: (v) => `git switch ${quoteArg(asString(v.name) || '<branch>')}`,
    execute: (project, v) => api.branchAction(project, 'switch', { name: asString(v.name) }),
  },
  {
    id: 'branch-create',
    title: '创建并切换分支 (Switch -c)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '基于指定提交或分支创建新分支并切换过去',
    keywords: ['branch', 'create', 'new', 'switch', '新建', '创建分支'],
    params: [
      { name: 'name', label: '新分支名称', type: 'text', required: true, placeholder: '例如 feat/command-palette' },
      { name: 'from', label: '起点提交/引用（可选）', type: 'commit', placeholder: '默认当前 HEAD' },
    ],
    buildCommand: (v) => {
      const args = ['git', 'switch', '-c', quoteArg(asString(v.name) || '<new-branch>')]
      const from = asString(v.from)
      if (from) args.push(quoteArg(formatCommandDisplayRef(from)))
      return args.join(' ')
    },
    execute: (project, v) => {
      const from = asString(v.from)
      return api.branchAction(project, 'create', from ? { name: asString(v.name), from } : { name: asString(v.name) })
    },
  },
  {
    id: 'branch-rename',
    title: '重命名分支 (Branch -m)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '重命名指定本地分支',
    keywords: ['branch', 'rename', '重命名', '分支'],
    params: [
      { name: 'from', label: '原分支名', type: 'branch', required: true },
      { name: 'to', label: '新分支名', type: 'text', required: true, placeholder: '输入新分支名…' },
    ],
    buildCommand: (v) => `git branch -m ${quoteArg(asString(v.from) || '<old>')} ${quoteArg(asString(v.to) || '<new>')}`,
    execute: (project, v) => api.branchAction(project, 'rename', { from: asString(v.from), to: asString(v.to) }),
  },
  {
    id: 'branch-delete',
    title: '删除分支 (Branch -d/-D)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '删除本地分支（可选强制删除 -D）',
    keywords: ['branch', 'delete', 'remove', '删除', '分支'],
    danger: true,
    params: [
      { name: 'name', label: '目标分支', type: 'branch', required: true },
      { name: 'force', label: '强制删除 (-D)', type: 'boolean', defaultValue: false },
    ],
    buildCommand: (v) => `git branch ${asBool(v.force) ? '-D' : '-d'} ${quoteArg(asString(v.name) || '<branch>')}`,
    execute: (project, v) => api.branchAction(project, 'delete', { name: asString(v.name), ...(asBool(v.force) ? { force: true } : {}) }),
  },
  {
    id: 'merge',
    title: '合并分支 (Merge)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '将指定分支合并到当前分支，支持 --no-ff、--squash 与 --abort',
    keywords: ['merge', '合并', '分支', 'squash', 'no-ff'],
    params: [
      {
        name: 'mode',
        label: '操作模式',
        type: 'select',
        defaultValue: 'merge',
        options: [
          { value: 'merge', label: '执行合并' },
          { value: 'abort', label: '中止合并 (--abort)' },
        ],
      },
      {
        name: 'name',
        label: '待合并分支',
        type: 'branch',
        required: true,
        includeRemotes: true,
        hiddenWhen: (v) => asString(v.mode) === 'abort',
      },
      { name: 'noFf', label: '禁用快进 (--no-ff)', type: 'boolean', defaultValue: false, hiddenWhen: (v) => asString(v.mode) === 'abort' },
      { name: 'squash', label: '压缩合并 (--squash)', type: 'boolean', defaultValue: false, hiddenWhen: (v) => asString(v.mode) === 'abort' },
    ],
    buildCommand: (v) => {
      if (asString(v.mode) === 'abort') return 'git merge --abort'
      const args = ['git', 'merge']
      if (asBool(v.noFf)) args.push('--no-ff')
      if (asBool(v.squash)) args.push('--squash')
      args.push(quoteArg(asString(v.name) || '<branch>'))
      return args.join(' ')
    },
    execute: (project, v) => {
      if (asString(v.mode) === 'abort') return api.branchAction(project, 'merge', { abort: true })
      const payload: Record<string, string | boolean> = { name: asString(v.name) }
      if (asBool(v.noFf)) payload.noFf = true
      if (asBool(v.squash)) payload.squash = true
      return api.branchAction(project, 'merge', payload)
    },
  },
  {
    id: 'rebase',
    title: '变基 (Rebase)',
    category: '分支',
    apiMethod: 'POST',
    apiPath: '/api/branch',
    summary: '将当前分支变基到目标分支，支持 --continue、--skip、--abort',
    keywords: ['rebase', '变基', 'continue', 'skip', 'abort'],
    params: [
      {
        name: 'mode',
        label: '操作模式',
        type: 'select',
        defaultValue: 'rebase',
        options: [
          { value: 'rebase', label: '执行变基' },
          { value: 'continue', label: '继续 (--continue)' },
          { value: 'skip', label: '跳过当前 (--skip)' },
          { value: 'abort', label: '中止 (--abort)' },
        ],
      },
      {
        name: 'name',
        label: '目标分支',
        type: 'branch',
        required: true,
        includeRemotes: true,
        hiddenWhen: (v) => asString(v.mode) !== 'rebase',
      },
    ],
    buildCommand: (v) => {
      const mode = asString(v.mode) || 'rebase'
      if (mode === 'continue') return 'git rebase --continue'
      if (mode === 'skip') return 'git rebase --skip'
      if (mode === 'abort') return 'git rebase --abort'
      return `git rebase ${quoteArg(asString(v.name) || '<branch>')}`
    },
    execute: (project, v) => {
      const mode = asString(v.mode) || 'rebase'
      if (mode === 'continue') return api.branchAction(project, 'rebase', { continue: true })
      if (mode === 'skip') return api.branchAction(project, 'rebase', { skip: true })
      if (mode === 'abort') return api.branchAction(project, 'rebase', { abort: true })
      return api.branchAction(project, 'rebase', { name: asString(v.name) })
    },
  },
  {
    id: 'stash-push',
    title: '保存暂存 (Stash Push)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stash',
    summary: '将当前工作区改动存入 Stash',
    keywords: ['stash', 'push', 'save', '贮藏', '暂存'],
    params: [{ name: 'message', label: '备注信息（可选）', type: 'text', placeholder: '例如 WIP: feature X' }],
    buildCommand: (v) => {
      const msg = asString(v.message)
      return msg ? `git stash push -m ${quoteArg(msg)}` : 'git stash push'
    },
    execute: (project, v) => api.stashAction(project, 'push', asString(v.message) ? { message: asString(v.message) } : {}),
  },
  {
    id: 'stash-apply',
    title: '应用暂存 (Stash Apply)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stash',
    summary: '应用指定 Stash 到工作区（保留 Stash 记录）',
    keywords: ['stash', 'apply', '恢复', '应用'],
    params: [{ name: 'ref', label: 'Stash 引用', type: 'stash', required: true }],
    buildCommand: (v) => `git stash apply ${quoteArg(asString(v.ref) || 'stash@{0}')}`,
    execute: (project, v) => api.stashAction(project, 'apply', { ref: asString(v.ref) }),
  },
  {
    id: 'stash-pop',
    title: '弹出暂存 (Stash Pop)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stash',
    summary: '应用并移除指定 Stash 记录',
    keywords: ['stash', 'pop', '弹出', '恢复'],
    params: [{ name: 'ref', label: 'Stash 引用', type: 'stash', required: true }],
    buildCommand: (v) => `git stash pop ${quoteArg(asString(v.ref) || 'stash@{0}')}`,
    execute: (project, v) => api.stashAction(project, 'pop', { ref: asString(v.ref) }),
  },
  {
    id: 'stash-drop',
    title: '丢弃暂存 (Stash Drop)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stash',
    summary: '永久删除指定 Stash 记录',
    keywords: ['stash', 'drop', 'delete', '删除'],
    danger: true,
    params: [{ name: 'ref', label: 'Stash 引用', type: 'stash', required: true }],
    buildCommand: (v) => `git stash drop ${quoteArg(asString(v.ref) || 'stash@{0}')}`,
    execute: (project, v) => api.stashAction(project, 'drop', { ref: asString(v.ref) }),
  },
  {
    id: 'stage-add',
    title: '暂存文件 (Add)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stage/add',
    summary: '暂存指定文件（留空则执行 git add -A）',
    keywords: ['add', 'stage', '暂存', '文件'],
    params: [{ name: 'paths', label: '文件路径（可选，逗号或换行分隔）', type: 'textarea', placeholder: '留空表示全部改动 (-A)' }],
    buildCommand: (v) => {
      const paths = parsePaths(asString(v.paths))
      return paths.length > 0 ? `git add -- ${paths.map((item) => quoteArg(item)).join(' ')}` : 'git add -A'
    },
    execute: (project, v) => api.stagePaths(project, parsePaths(asString(v.paths))),
  },
  {
    id: 'stage-unstage',
    title: '取消暂存 (Restore --staged)',
    category: '暂存',
    apiMethod: 'POST',
    apiPath: '/api/stage/unstage',
    summary: '将指定文件移出暂存区',
    keywords: ['unstage', 'restore', '取消暂存'],
    params: [{ name: 'paths', label: '文件路径（逗号或换行分隔）', type: 'textarea', required: true, placeholder: '例如 src/App.tsx, README.md' }],
    buildCommand: (v) => {
      const paths = parsePaths(asString(v.paths))
      return `git restore --staged -- ${paths.length > 0 ? paths.map((item) => quoteArg(item)).join(' ') : '<path>'}`
    },
    execute: (project, v) => api.unstagePaths(project, parsePaths(asString(v.paths))),
  },
  {
    id: 'fetch',
    title: '抓取远端 (Fetch)',
    category: '远端',
    apiMethod: 'POST',
    apiPath: '/api/remote/fetch',
    summary: '从远端仓库抓取最新提交与引用',
    keywords: ['fetch', 'prune', '抓取', '远端'],
    params: [
      { name: 'remote', label: '远端名称（可选）', type: 'remote', allowEmpty: true, emptyLabel: '默认远端' },
      { name: 'prune', label: '清理失效远程引用 (--prune)', type: 'boolean', defaultValue: false },
    ],
    buildCommand: (v) => {
      const args = ['git', 'fetch']
      if (asBool(v.prune)) args.push('--prune')
      const remote = asString(v.remote)
      if (remote) args.push(quoteArg(remote))
      return args.join(' ')
    },
    execute: (project, v) =>
      api.remoteAction(project, 'fetch', {
        ...(asString(v.remote) ? { remote: asString(v.remote) } : {}),
        ...(asBool(v.prune) ? { prune: true } : {}),
      }),
  },
  {
    id: 'pull',
    title: '拉取远端 (Pull)',
    category: '远端',
    apiMethod: 'POST',
    apiPath: '/api/remote/pull',
    summary: '从远端拉取并合并/变基到本地分支',
    keywords: ['pull', 'rebase', '拉取', '远端'],
    params: [
      { name: 'remote', label: '远端名称（可选）', type: 'remote', allowEmpty: true, emptyLabel: '默认跟踪远端' },
      { name: 'branch', label: '远端分支（可选，需指定远端）', type: 'text', placeholder: '例如 main' },
      { name: 'rebase', label: '使用变基 (--rebase)', type: 'boolean', defaultValue: false },
    ],
    buildCommand: (v) => {
      const args = ['git', 'pull']
      if (asBool(v.rebase)) args.push('--rebase')
      return buildRemoteArgs(args, v).join(' ')
    },
    execute: (project, v) =>
      api.remoteAction(project, 'pull', {
        ...(asString(v.remote) ? { remote: asString(v.remote) } : {}),
        ...(asString(v.branch) ? { branch: asString(v.branch) } : {}),
        ...(asBool(v.rebase) ? { rebase: true } : {}),
      }),
  },
  {
    id: 'push',
    title: '推送到远端 (Push)',
    category: '远端',
    apiMethod: 'POST',
    apiPath: '/api/remote/push',
    summary: '将本地提交推送至远端，支持 -u 与 --force-with-lease',
    keywords: ['push', 'force', 'upstream', '推送', '远端'],
    params: [
      { name: 'remote', label: '远端名称（可选）', type: 'remote', allowEmpty: true, emptyLabel: '默认跟踪远端' },
      { name: 'branch', label: '远端分支（可选，需指定远端）', type: 'text', placeholder: '例如 main' },
      { name: 'setUpstream', label: '关联上游分支 (-u)', type: 'boolean', defaultValue: false },
      { name: 'force', label: '安全强推 (--force-with-lease)', type: 'boolean', defaultValue: false },
    ],
    buildCommand: (v) => {
      const args = ['git', 'push']
      if (asBool(v.force)) args.push('--force-with-lease')
      if (asBool(v.setUpstream)) args.push('-u')
      return buildRemoteArgs(args, v).join(' ')
    },
    execute: (project, v) =>
      api.remoteAction(project, 'push', {
        ...(asString(v.remote) ? { remote: asString(v.remote) } : {}),
        ...(asString(v.branch) ? { branch: asString(v.branch) } : {}),
        ...(asBool(v.setUpstream) ? { setUpstream: true } : {}),
        ...(asBool(v.force) ? { force: true } : {}),
      }),
  },
]
