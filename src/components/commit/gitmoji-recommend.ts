import type { CommitDiffSignals, CommitOptions, FileChange, RepoInProgress } from '../../types'
import { GITMOJI_BY_CODE, type GitmojiEntry } from './gitmoji'

export interface GitmojiRecommendation {
  entry: GitmojiEntry
  reason: string
  score: number
}

export interface RecommendContext {
  changes: FileChange[]
  commitOptions: CommitOptions
  inProgress: RepoInProgress
  signals: CommitDiffSignals | null
}

const MAX_RECOMMENDATIONS = 6
const FALLBACK_CODES = [':sparkles:', ':bug:', ':recycle:', ':memo:', ':lipstick:', ':wrench:']

const DOC_FILE_RE = /(?:^|\/)(?:readme|changelog|contributing|docs?|wiki)(?:\/|\.)|\.(?:md|mdx|rst|txt)$/iu
const STYLE_FILE_RE = /\.(?:css|scss|sass|less|styl|postcss)$/iu
const TEST_FILE_RE = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/iu
const CI_FILE_RE = /(?:^|\/)(?:\.github\/workflows\/|\.gitlab-ci\.ya?ml|Jenkinsfile|\.circleci\/|\.travis\.yml)/iu
const CONFIG_FILE_RE =
  /(?:^|\/)(?:tsconfig[^/]*\.json|vite\.config\.[^/]+|vitest\.config\.[^/]+|\.ox(?:lint|fmt)rc[^/]*|\.eslintrc[^/]*|\.prettierrc[^/]*|eslint\.config\.[^/]+|\.editorconfig|\.env[^/]*|pnpm-workspace\.yaml|[^/]+\.toml)$/iu
const DEP_FILE_RE =
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock|Cargo\.toml|Cargo\.lock|pyproject\.toml|go\.mod|go\.sum|requirements\.txt)$/iu
const ASSET_FILE_RE = /\.(?:png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|eot|mp3|mp4|wav|webm)$/iu
const LICENSE_FILE_RE = /(?:^|\/)(?:LICENSE|COPYING|NOTICE)(?:\.[a-z]+)?$/iu
const GITIGNORE_FILE_RE = /(?:^|\/)\.gitignore$/iu
const SCRIPT_FILE_RE = /(?:^|\/)scripts\//iu
const TYPE_FILE_RE = /\.d\.ts$|(?:^|\/)types?\.[cm]?ts$/iu
const I18N_FILE_RE = /(?:^|\/)(?:locales?|i18n|l10n|translations?)\/|\.(?:po|pot|arb)$/iu
const DB_FILE_RE = /(?:^|\/)(?:migrations?|schema\.sql|prisma\/)|\.(?:sql|sqlite)$/iu

function countByPattern(paths: string[], pattern: RegExp): number {
  let count = 0
  for (const p of paths) {
    if (pattern.test(p)) count++
  }
  return count
}

function summarizeChanges(changes: FileChange[]) {
  const staged = changes.filter((item) => item.staged)
  const target = staged.length > 0 ? staged : changes
  const active = target.filter((item) => item.kind !== 'ignored')

  let added = 0
  let modified = 0
  let deleted = 0
  let renamed = 0
  let unmerged = 0
  const paths: string[] = []

  for (const item of active) {
    paths.push(item.path)
    if (item.kind === 'added' || item.kind === 'untracked') added++
    else if (item.kind === 'deleted') deleted++
    else if (item.kind === 'renamed' || item.kind === 'copied') renamed++
    else if (item.kind === 'unmerged') unmerged++
    else modified++
  }

  return { target: active, total: active.length, added, modified, deleted, renamed, unmerged, paths }
}

function createRecommender() {
  const map = new Map<string, GitmojiRecommendation>()
  function add(code: string, reason: string, score: number) {
    const entry = GITMOJI_BY_CODE.get(code)
    if (!entry) return
    const existing = map.get(code)
    if (!existing || score > existing.score) {
      map.set(code, { entry, reason, score })
    }
  }
  return { add, map }
}

function applyCommitOptionRules(ctx: RecommendContext, add: (code: string, reason: string, score: number) => void) {
  if (ctx.commitOptions.noVerify) {
    add(':boom:', '已勾选 --no-verify', 100)
  }
  if (ctx.commitOptions.amend) {
    add(':adhesive_bandage:', '已勾选 --amend', 82)
  }
  if (ctx.commitOptions.allowEmpty) {
    add(':construction:', '已勾选 --allow-empty', 84)
  }
  if (ctx.inProgress === 'MERGE') {
    add(':twisted_rightwards_arrows:', '当前处于合并中', 98)
  }
}

function applyFilePatternRules(summary: ReturnType<typeof summarizeChanges>, add: (code: string, reason: string, score: number) => void) {
  const { total, added, modified, deleted, renamed, unmerged, paths } = summary
  if (total === 0) return

  if (unmerged > 0) add(':twisted_rightwards_arrows:', `含 ${unmerged} 个冲突文件`, 96)

  if (deleted > 0 && (deleted === total || deleted > modified + added)) {
    add(':fire:', deleted === total ? '全部为删除文件' : `删 ${deleted} 多于改+增 ${modified + added}`, 95)
  }
  if (renamed >= 2 || (renamed >= 1 && renamed / total >= 0.4)) {
    add(':truck:', `${renamed} 个文件移动/重命名`, 92)
  }
  if (added === total && total >= 1) {
    add(':sparkles:', '全部为新增文件', 70)
  }

  const ratio = (pattern: RegExp) => countByPattern(paths, pattern) / total
  const docRatio = ratio(DOC_FILE_RE)
  const styleRatio = ratio(STYLE_FILE_RE)
  const testRatio = ratio(TEST_FILE_RE)
  const ciCount = countByPattern(paths, CI_FILE_RE)
  const configRatio = ratio(CONFIG_FILE_RE)
  const depCount = countByPattern(paths, DEP_FILE_RE)
  const assetRatio = ratio(ASSET_FILE_RE)
  const scriptRatio = ratio(SCRIPT_FILE_RE)
  const typeRatio = ratio(TYPE_FILE_RE)
  const i18nRatio = ratio(I18N_FILE_RE)
  const dbRatio = ratio(DB_FILE_RE)

  if (countByPattern(paths, GITIGNORE_FILE_RE) > 0 && total <= 3) add(':see_no_evil:', '修改 .gitignore', 80)
  if (countByPattern(paths, LICENSE_FILE_RE) > 0) add(':page_facing_up:', '涉及 LICENSE 文件', 80)
  if (ciCount > 0 && ciCount / total >= 0.4) add(':construction_worker:', 'CI 流程配置变更', 86)
  if (docRatio >= 0.5) add(':memo:', docRatio === 1 ? '全部为文档文件' : '以文档改动为主', 85)
  if (styleRatio >= 0.5) add(':lipstick:', styleRatio === 1 ? '全部为样式文件' : '以样式改动为主', 84)
  if (testRatio >= 0.5) add(':white_check_mark:', '以测试文件为主', 84)
  if (configRatio >= 0.5) add(':wrench:', '以配置文件为主', 78)
  if (assetRatio >= 0.6) add(':bento:', '以静态资源为主', 78)
  if (scriptRatio >= 0.5) add(':hammer:', '构建/开发脚本变更', 76)
  if (typeRatio >= 0.6) add(':label:', '以类型定义为主', 76)
  if (i18nRatio >= 0.5) add(':globe_with_meridians:', '国际化/文案资源变更', 76)
  if (dbRatio >= 0.5) add(':card_file_box:', '数据库/迁移脚本变更', 78)
  if (depCount > 0 && total <= 3) add(':arrow_up:', '涉及依赖清单/锁文件', 62)
}

function applyDiffSignalRules(
  signals: CommitDiffSignals | null,
  summary: ReturnType<typeof summarizeChanges>,
  add: (code: string, reason: string, score: number) => void,
) {
  if (!signals) return
  const totalChanged = signals.addedLines + signals.removedLines
  const totalLog = signals.logAddedLines + signals.logRemovedLines

  if (totalChanged >= 2 && (totalLog / totalChanged >= 0.5 || (signals.addedLines >= 2 && signals.logAddedLines / signals.addedLines >= 0.5))) {
    add(':loud_sound:', 'Diff 过半行含 log', 94)
  } else if (signals.logRemovedLines >= 2 && signals.logRemovedLines > signals.logAddedLines * 2) {
    add(':mute:', `移除了 ${signals.logRemovedLines} 行日志`, 81)
  }

  if (signals.removedLines >= 10 && signals.removedLines > signals.addedLines * 2) {
    add(':x:', `大幅删减 (${signals.removedLines} 行)`, 79)
  }
  if (summary.modified >= 3 && signals.addedLines >= 15 && signals.removedLines >= 15) {
    const ratio = Math.min(signals.addedLines, signals.removedLines) / Math.max(signals.addedLines, signals.removedLines)
    if (ratio >= 0.55) add(':recycle:', '多文件增删接近重构', 75)
  }

  if (signals.depsAdded > 0 && signals.depsRemoved === 0) add(':heavy_plus_sign:', '依赖文件中新增依赖', 83)
  else if (signals.depsRemoved > 0 && signals.depsAdded === 0) add(':heavy_minus_sign:', '依赖文件中移除依赖', 83)
  else if (signals.depsAdded > 0 && signals.depsRemoved > 0) add(':arrow_up:', '依赖版本更新/替换', 77)

  if (signals.todoLines >= 2) add(':construction:', `新增 ${signals.todoLines} 处 TODO/FIXME`, 72)
  if (signals.errorHandlingLines >= 3) add(':goal_net:', '多处错误捕获/处理', 72)
  if (signals.a11yLines >= 2) add(':wheelchair:', '涉及无障碍属性', 71)
  if (signals.animationLines >= 2) add(':dizzy:', '涉及动画/过渡样式', 71)
  if (signals.concurrencyLines >= 2) add(':thread:', '涉及并发/异步控制', 70)
  if (signals.testAssertLines >= 3) add(':white_check_mark:', '新增/修改多处断言', 74)
  if (signals.securityLines >= 3) add(':lock:', '涉及安全/凭据逻辑', 73)
  if (signals.validationLines >= 3) add(':safety_vest:', '涉及参数/Schema 校验', 70)
  if (signals.addedLines >= 3 && signals.commentAddedLines / signals.addedLines >= 0.6) {
    add(':bulb:', '新增内容以注释为主', 78)
  }
}

export function recommendGitmojis(ctx: RecommendContext): { items: GitmojiRecommendation[]; isFallback: boolean } {
  const { add, map } = createRecommender()
  const summary = summarizeChanges(ctx.changes)

  applyCommitOptionRules(ctx, add)
  applyFilePatternRules(summary, add)
  applyDiffSignalRules(ctx.signals, summary, add)

  const ranked = [...map.values()].toSorted((a, b) => b.score - a.score).slice(0, MAX_RECOMMENDATIONS)
  if (ranked.length > 0) {
    return { items: ranked, isFallback: false }
  }

  const fallback = FALLBACK_CODES.map((code) => GITMOJI_BY_CODE.get(code))
    .filter((entry): entry is GitmojiEntry => Boolean(entry))
    .map((entry, idx) => ({ entry, reason: '常用推荐', score: 10 - idx }))
  return { items: fallback, isFallback: true }
}
