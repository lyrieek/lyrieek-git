export interface GitmojiEntry {
  emoji: string
  code: string
  shortLabel: string
  label: string
  detail: string
  description: string
  keywords: string[]
  prefix?: string
}

export const GITMOJI_CATALOG_A: readonly GitmojiEntry[] = [
  {
    emoji: '✨',
    code: ':sparkles:',
    shortLabel: 'New feature',
    label: '新功能',
    detail: '引入全新的功能、模块、接口或面向用户的能力（通常对应 Conventional Commits 的 feat）。',
    description: 'Introduce new features.',
    keywords: ['feat', 'feature', 'new'],
    prefix: 'feat',
  },

  {
    emoji: '🐛',
    code: ':bug:',
    shortLabel: 'Fix bug',
    label: '修复 Bug',
    detail: '修复程序中的逻辑错误、崩溃或异常行为（通常对应 fix）。',
    description: 'Fix a bug.',
    keywords: ['fix', 'bug', 'bugfix'],
    prefix: 'fix',
  },

  {
    emoji: '🚑️',
    code: ':ambulance:',
    shortLabel: 'Hotfix',
    label: '紧急热修复',
    detail: '用于线上严重故障或阻塞性问题的紧急热修复，需要优先合并发布。',
    description: 'Critical hotfix.',
    keywords: ['hotfix', 'fix', 'critical'],
    prefix: 'fix',
  },

  {
    emoji: '🩹',
    code: ':adhesive_bandage:',
    shortLabel: 'Minor fix',
    label: '简单小修复',
    detail: '修复非关键的小问题、边界情况或顺手补丁（通常也适合 --amend 修补）。',
    description: 'Simple fix for a non-critical issue.',
    keywords: ['fix', 'patch', 'minor'],
    prefix: 'fix',
  },

  {
    emoji: '♻️',
    code: ':recycle:',
    shortLabel: 'Refactor',
    label: '代码重构',
    detail: '在不改变外部行为的前提下优化代码结构、职责拆分与可维护性。',
    description: 'Refactor code.',
    keywords: ['refactor', 'clean'],
    prefix: 'refactor',
  },

  {
    emoji: '🎨',
    code: ':art:',
    shortLabel: 'Code format',
    label: '代码结构/格式',
    detail: '改善代码排版、命名一致性、缩进或模块组织结构，不涉及业务功能变化。',
    description: 'Improve structure / format of the code.',
    keywords: ['style', 'format', 'structure'],
    prefix: 'refactor',
  },

  {
    emoji: '⚡️',
    code: ':zap:',
    shortLabel: 'Performance',
    label: '性能优化',
    detail: '提升运行速度、减少内存/网络开销或优化渲染与查询效率。',
    description: 'Improve performance.',
    keywords: ['perf', 'performance', 'speed'],
    prefix: 'perf',
  },

  {
    emoji: '🔥',
    code: ':fire:',
    shortLabel: 'Remove code',
    label: '删除代码或文件',
    detail: '主动移除不再需要的代码、旧模块、过期文件或冗余资源。',
    description: 'Remove code or files.',
    keywords: ['remove', 'delete', 'prune', 'clean'],
    prefix: 'chore',
  },

  {
    emoji: '❌',
    code: ':x:',
    shortLabel: 'Cancel / drop',
    label: '移除/禁用/取消',
    detail: '明确删除某项功能、撤销方案、禁用开关或否决不再保留的改动。',
    description: 'Remove, cancel, or disable something.',
    keywords: ['remove', 'cancel', 'disable', 'drop', 'delete', 'x'],
    prefix: 'chore',
  },

  {
    emoji: '🚫',
    code: ':no_entry_sign:',
    shortLabel: 'Block / forbid',
    label: '禁止/限制操作',
    detail: '添加限制策略、拦截非法操作或阻止特定不支持的行为。',
    description: 'Block, restrict, or forbid unsupported behavior.',
    keywords: ['block', 'forbid', 'restrict', 'deny', 'ban'],
    prefix: 'chore',
  },

  {
    emoji: '💄',
    code: ':lipstick:',
    shortLabel: 'UI & style',
    label: 'UI 与样式',
    detail: '新增或调整界面布局、CSS 样式、主题配色、间距与视觉表现。',
    description: 'Add or update the UI and style files.',
    keywords: ['ui', 'css', 'style', 'design'],
    prefix: 'style',
  },

  {
    emoji: '📝',
    code: ':memo:',
    shortLabel: 'Docs',
    label: '文档变更',
    detail: '新增或更新 README、使用说明、设计文档或 API 参考资料。',
    description: 'Add or update documentation.',
    keywords: ['docs', 'doc', 'readme', 'documentation'],
    prefix: 'docs',
  },

  {
    emoji: '📖',
    code: ':book:',
    shortLabel: 'Wiki / guide',
    label: '指南与手册',
    detail: '编写或完善教程、开发者手册、Wiki 页面或示例说明。',
    description: 'Add or update guides and handbooks.',
    keywords: ['guide', 'wiki', 'manual', 'docs'],
    prefix: 'docs',
  },

  {
    emoji: '🚀',
    code: ':rocket:',
    shortLabel: 'Deploy',
    label: '部署发布',
    detail: '执行线上部署、构建发布流程或推出新的可用版本。',
    description: 'Deploy stuff.',
    keywords: ['deploy', 'ship', 'release'],
  },

  {
    emoji: '🎉',
    code: ':tada:',
    shortLabel: 'Initial commit',
    label: '项目初始化',
    detail: '项目创建、首次提交或达成值得纪念的里程碑。',
    description: 'Begin a project.',
    keywords: ['init', 'initial', 'begin'],
  },

  {
    emoji: '✅',
    code: ':white_check_mark:',
    shortLabel: 'Tests',
    label: '测试相关',
    detail: '新增单元测试/集成测试、补充断言覆盖或修复并让测试通过。',
    description: 'Add, update, or pass tests.',
    keywords: ['test', 'tests', 'pass'],
    prefix: 'test',
  },

  {
    emoji: '✔️',
    code: ':heavy_check_mark:',
    shortLabel: 'Done / check',
    label: '确认/完成检查',
    detail: '标记任务核验通过、清单项完成或小范围合规检查完成。',
    description: 'Confirm checks or mark task complete.',
    keywords: ['check', 'done', 'verify', 'ok'],
    prefix: 'chore',
  },

  {
    emoji: '🧪',
    code: ':test_tube:',
    shortLabel: 'Failing test',
    label: '添加失败测试',
    detail: '在 TDD 流程中先添加一个用于复现问题或验证需求的失败测试。',
    description: 'Add a failing test.',
    keywords: ['test', 'tdd'],
    prefix: 'test',
  },

  {
    emoji: '📸',
    code: ':camera_flash:',
    shortLabel: 'Snapshots',
    label: '测试快照',
    detail: '生成、审查或更新 UI / 序列化测试的 snapshot 快照文件。',
    description: 'Add or update snapshots.',
    keywords: ['snapshot', 'test'],
    prefix: 'test',
  },

  {
    emoji: '🤡',
    code: ':clown_face:',
    shortLabel: 'Mock data',
    label: 'Mock 数据',
    detail: '添加或调整测试用的 mock、stub、fake 数据与模拟服务。',
    description: 'Mock things.',
    keywords: ['mock', 'stub', 'test'],
    prefix: 'test',
  },

  {
    emoji: '🚚',
    code: ':truck:',
    shortLabel: 'Move / rename',
    label: '移动/重命名文件',
    detail: '移动目录结构、调整文件路径或重命名组件/模块资源。',
    description: 'Move or rename resources.',
    keywords: ['move', 'rename', 'file', 'path'],
    prefix: 'chore',
  },

  {
    emoji: '💥',
    code: ':boom:',
    shortLabel: 'Breaking',
    label: '破坏性变更',
    detail: '引入不向后兼容的改动，或强制跳过校验（如 --no-verify）的高风险提交。',
    description: 'Introduce breaking changes.',
    keywords: ['breaking', 'major', 'no-verify'],
  },

  {
    emoji: '⚠️',
    code: ':warning:',
    shortLabel: 'Warning',
    label: '风险/注意事项',
    detail: '标注存在兼容性风险、行为变化提醒或需要调用方关注的变更。',
    description: 'Add caution or highlight risky changes.',
    keywords: ['warn', 'warning', 'caution', 'risk'],
  },

  {
    emoji: '🚨',
    code: ':rotating_light:',
    shortLabel: 'Fix lint',
    label: '修复 Lint/警告',
    detail: '消除编译器错误、类型告警以及 oxlint / eslint / stylelint 提示。',
    description: 'Fix compiler / linter warnings.',
    keywords: ['lint', 'warning', 'oxlint', 'eslint'],
    prefix: 'fix',
  },

  {
    emoji: '🚧',
    code: ':construction:',
    shortLabel: 'WIP',
    label: '进行中 (WIP)',
    detail: '尚未完成的阶段性存档提交、草稿改动或临时占位提交（含 --allow-empty）。',
    description: 'Work in progress.',
    keywords: ['wip', 'progress', 'draft'],
  },

  {
    emoji: '🔒️',
    code: ':lock:',
    shortLabel: 'Security fix',
    label: '安全与隐私修复',
    detail: '修复 XSS、CSRF、越权、注入或敏感信息泄露等安全与隐私隐患。',
    description: 'Fix security or privacy issues.',
    keywords: ['security', 'privacy', 'fix'],
    prefix: 'fix',
  },

  {
    emoji: '🛡️',
    code: ':shield:',
    shortLabel: 'Hardening',
    label: '安全加固/防护',
    detail: '增强输入防御、限流保护、沙箱边界或系统整体安全性。',
    description: 'Add security hardening and protection.',
    keywords: ['security', 'protect', 'guard', 'safe'],
    prefix: 'fix',
  },

  {
    emoji: '🔐',
    code: ':closed_lock_with_key:',
    shortLabel: 'Secrets',
    label: '密钥/凭据管理',
    detail: '新增或更新加密密钥、证书、环境变量模板或认证凭据配置。',
    description: 'Add or update secrets.',
    keywords: ['secrets', 'key', 'env', 'auth'],
  },

  {
    emoji: '🛂',
    code: ':passport_control:',
    shortLabel: 'Auth & roles',
    label: '权限/授权相关',
    detail: '修改用户身份认证、RBAC 角色权限、访问控制或登录鉴权流程。',
    description: 'Work on authorization, roles and permissions.',
    keywords: ['auth', 'role', 'permission'],
  },

  {
    emoji: '🔖',
    code: ':bookmark:',
    shortLabel: 'Release tag',
    label: '版本/标签发布',
    detail: '更新版本号（package.json）、CHANGELOG 或打发布版本 Git Tag。',
    description: 'Release / Version tags.',
    keywords: ['release', 'version', 'tag', 'bump'],
    prefix: 'chore',
  },

  {
    emoji: '💚',
    code: ':green_heart:',
    shortLabel: 'Fix CI',
    label: '修复 CI 构建',
    detail: '修复持续集成流水线中失败的构建、测试或打包步骤。',
    description: 'Fix CI Build.',
    keywords: ['ci', 'fix', 'build'],
    prefix: 'ci',
  },

  {
    emoji: '👷',
    code: ':construction_worker:',
    shortLabel: 'CI system',
    label: 'CI 构建系统',
    detail: '新增或修改 GitHub Actions、GitLab CI、Jenkins 等自动化流水线配置。',
    description: 'Add or update CI build system.',
    keywords: ['ci', 'workflow', 'pipeline', 'github'],
    prefix: 'ci',
  },

  {
    emoji: '🤖',
    code: ':robot:',
    shortLabel: 'Automation',
    label: '自动化/机器人',
    detail: '引入自动化脚本、Bot 工作流、自动生成代码或 AI 协作配置。',
    description: 'Add or update automation or bots.',
    keywords: ['bot', 'auto', 'automation', 'ai'],
    prefix: 'chore',
  },

  {
    emoji: '➕',
    code: ':heavy_plus_sign:',
    shortLabel: 'Add dep',
    label: '添加依赖',
    detail: '向项目新增运行时或开发依赖包，并同步更新 lock 文件。',
    description: 'Add a dependency.',
    keywords: ['deps', 'add', 'install'],
    prefix: 'build',
  },

  {
    emoji: '➖',
    code: ':heavy_minus_sign:',
    shortLabel: 'Remove dep',
    label: '移除依赖',
    detail: '卸载不再使用的第三方依赖包，精简包体积与维护成本。',
    description: 'Remove a dependency.',
    keywords: ['deps', 'remove', 'uninstall'],
    prefix: 'build',
  },

  {
    emoji: '⬆️',
    code: ':arrow_up:',
    shortLabel: 'Upgrade dep',
    label: '升级依赖',
    detail: '将第三方库、工具链或运行时环境升级到更高版本。',
    description: 'Upgrade dependencies.',
    keywords: ['deps', 'upgrade', 'bump', 'chore'],
    prefix: 'build',
  },

  {
    emoji: '⬇️',
    code: ':arrow_down:',
    shortLabel: 'Downgrade dep',
    label: '降级依赖',
    detail: '因兼容性或回归问题将依赖包回退到更稳定的低版本。',
    description: 'Downgrade dependencies.',
    keywords: ['deps', 'downgrade', 'chore'],
    prefix: 'build',
  },

  {
    emoji: '📌',
    code: ':pushpin:',
    shortLabel: 'Pin dep',
    label: '固定依赖版本',
    detail: '移除宽松版本范围（如 ^/~），将依赖锁定到精确版本号。',
    description: 'Pin dependencies to specific versions.',
    keywords: ['deps', 'pin', 'version'],
    prefix: 'build',
  },

  {
    emoji: '🔧',
    code: ':wrench:',
    shortLabel: 'Config',
    label: '修改配置文件',
    detail: '新增或更新 tsconfig、vite、lint、formatter 等项目配置文件。',
    description: 'Add or update configuration files.',
    keywords: ['config', 'chore', 'settings'],
    prefix: 'chore',
  },

  {
    emoji: '⚙️',
    code: ':gear:',
    shortLabel: 'Settings',
    label: '系统/参数设置',
    detail: '调整应用设置项、默认行为参数或运行时选项开关。',
    description: 'Update app settings or runtime options.',
    keywords: ['settings', 'gear', 'options', 'config'],
    prefix: 'chore',
  },

  {
    emoji: '🔨',
    code: ':hammer:',
    shortLabel: 'Scripts',
    label: '开发脚本/工具',
    detail: '新增或修改本地构建脚本、清理工具、打包流程或命令行辅助脚本。',
    description: 'Add or update development scripts.',
    keywords: ['build', 'script', 'tooling', 'chore'],
    prefix: 'build',
  },

  {
    emoji: '🛠️',
    code: ':hammer_and_wrench:',
    shortLabel: 'Tooling',
    label: '工具链维护',
    detail: '综合维护开发工具链、调试设施、编辑器配置或工程化脚手架。',
    description: 'Improve developer tooling and maintenance.',
    keywords: ['tooling', 'maintenance', 'tools', 'dx'],
    prefix: 'chore',
  },

  {
    emoji: '📦️',
    code: ':package:',
    shortLabel: 'Build / pkg',
    label: '编译产物/打包',
    detail: '新增或更新编译输出产物、打包配置（dist / bundle / npm package）。',
    description: 'Add or update compiled files or packages.',
    keywords: ['build', 'package', 'dist', 'bundle'],
    prefix: 'build',
  },

  {
    emoji: '🌐',
    code: ':globe_with_meridians:',
    shortLabel: 'i18n / l10n',
    label: '国际化/本地化',
    detail: '添加或更新多语言翻译文案、时区日期格式及本地化资源。',
    description: 'Internationalization and localization.',
    keywords: ['i18n', 'l10n', 'locale', 'translate'],
  },

  {
    emoji: '💬',
    code: ':speech_balloon:',
    shortLabel: 'Copy / text',
    label: '更新文案/提示',
    detail: '润色界面提示语、错误信息、按钮文字或业务显示文案。',
    description: 'Add or update text and literals.',
    keywords: ['text', 'copy', 'i18n', 'wording'],
  },
]
