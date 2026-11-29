# 服务端规划（PLAN）

> lyrieek-git 的 Fastify 后端从 `old-vue2` 分支的 Express 实现迁移而来。本文件记录约定、已完成接口和待实现清单，改代码前先读一遍。

## 1. 目标

- 前后端同源：一个 Fastify 进程同时提供 `/api/*` 和 Vite 构建的 SPA，开发时 Vite 以中间件挂载（HMR）。
- 把 `old-vue2` 里「用 execa 薄封装 git 命令」的能力迁到 Fastify，同时修掉旧实现里的全局 cwd、shell 拼接、文本解析等坑。
- 前端（React）只通过 `/api/*` 访问后端，不直接操作文件系统。

## 2. 技术栈

| 层     | 选型                                              |
| ------ | ------------------------------------------------- |
| 服务   | Fastify 5 + `@fastify/vite` 10                    |
| 子进程 | `execa` 10（数组传参，不拼 shell）                |
| 语言   | TypeScript（`tsconfig.node.json`，NodeNext，ESM） |
| 规范   | oxfmt + oxlint（`pnpm lint`）                     |

端口：`1576`（旧版是 `3516`）。

## 3. 目录结构

```
src/server/
  index.ts              # 启动、注册路由、统一错误处理
  api-git.ts            # GET /api/health
  PLAN.md               # 本文件
  lib/
    command-log.ts      # git 命令审计日志（内存 + ~/.lyrieek-git/commands.log）
    errors.ts           # HttpError
    git.ts              # runGit / GitError
    gpg.ts              # gpg --list-keys 解析
    http.ts             # ok() / fail()
    paths.ts            # resolveSafe / PathError
    refs.ts             # assertRef / assertRemote
    settings.ts         # 项目列表持久化
    ssh.ts              # ssh-agent / ssh-add 封装
    status.ts           # git status --porcelain=v2 解析
  routes/
    project.ts          # 项目、目录、config、explorer、项目管理
    status.ts           # status、diff、file
    stage.ts            # add/unstage/undo/hidden/stash
    branch.ts           # 分支列表与操作
    commit.ts           # commit/log/graph/show/reset
    remote.ts           # remote/fetch/pull/push
    ssh.ts              # ssh-agent、ssh key、gpg keys
    command-log.ts      # 命令审计日志查询
```

前端组件在 `src/components/`，只通过 `src/api.ts` 调 `/api/*`。

## 4. 全局约定

### 4.1 URL

- 业务接口一律 `/api/...`。
- `/` 交给 `@fastify/vite` 返回 `index.html`。
- 旧接口（`/status`、`/branch` 等）不再保留，前端统一改走 `/api`。

### 4.2 响应格式

成功：

```json
{ "ok": true, "data": {} }
```

失败：

```json
{
  "ok": false,
  "error": {
    "message": "fatal: not a git repository",
    "command": "git status --porcelain=v2 --branch -z",
    "stdout": "",
    "stderr": "fatal: ...",
    "exitCode": 128
  }
}
```

- `ok: true` 时 `data` 一定存在。
- 不再像旧版那样把整个 execa 结果直接丢给前端，也不再使用 202/204 表达业务状态。

### 4.3 项目上下文（cwd）

**永远不调用 `process.chdir()`**。旧实现靠全局 cwd，两个标签页会互相改目录。

- 活动项目保存在 `~/.lyrieek-git/projects.json`，可用环境变量 `LYRIEEK_GIT_HOME` 覆盖目录。
- 文件不存在时自动创建，默认项目 = 启动进程时的 `process.cwd()`。
- 每条 git 命令都显式传 `cwd`：`runGit(['status'], { cwd })`。
- 接口可用 `?path=` 指定项目内子目录，必须经过 `resolveSafe`。

### 4.4 错误映射

| 错误        | HTTP                | 说明                                |
| ----------- | ------------------- | ----------------------------------- |
| `GitError`  | 400                 | 附带 command/stdout/stderr/exitCode |
| `PathError` | 400                 | 路径越出项目根目录                  |
| 其他        | `statusCode ?? 500` | 记录日志后返回 `message`            |

错误处理集中在 `src/server/index.ts` 的 `setErrorHandler`。

### 4.5 安全

- 所有用户提供的路径走 `resolveSafe(base, rel)`，禁止目录穿越。
- 执行 git 一律 `execa('git', [...args])`，**禁止 `shell: true`**、禁止字符串拼接命令。
- 提交信息等自由文本走 stdin（`-F -`），不放进参数或 shell。
- 读取文件限制 1MB，含 NUL 字节按二进制拒绝（415）。

### 4.6 命令执行

`lib/git.ts`：

```ts
runGit(args: string[], { cwd, timeout?, input?, env?, allowFailure? })
```

- 默认超时 30s，`reject: false` 手动判断 `exitCode`。
- 非 0 且未 `allowFailure` 时抛 `GitError`。
- `stripFinalNewline: false`，便于解析 `-z` 输出。
- `windowsHide: true`，避免 Windows 弹窗。

## 5. 已完成

### 5.1 lib

| 文件             | 导出                                                                                  | 作用                        |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------------- |
| `command-log.ts` | `recordCommand`、`readCommandLog`                                                     | git 命令审计日志            |
| `errors.ts`      | `HttpError`                                                                           | 带状态码的业务错误          |
| `git.ts`         | `runGit`、`GitError`                                                                  | 统一 git 调用与错误         |
| `gpg.ts`         | `listGpgKeys`                                                                         | `gpg --list-keys` 结构化    |
| `http.ts`        | `ok`、`fail`                                                                          | 响应包装                    |
| `paths.ts`       | `resolveSafe`、`PathError`                                                            | 路径越界校验                |
| `refs.ts`        | `assertRef`、`assertBranch`、`assertRemote`                                           | 分支/提交/remote 参数白名单 |
| `settings.ts`    | `loadProjects`、`saveProjects`、`getActiveProject`、`selectProject`、`resolveProject` | 项目列表                    |
| `ssh.ts`         | `ensureAgent`、`sshAdd`、`resolveKeyPath`、`parseSshKeys` 等                          | ssh-agent / ssh-add 封装    |
| `status.ts`      | `readStatus`                                                                          | 解析 porcelain v2           |

`readStatus` 返回：

```ts
{
  branch: string | null
  oid: string | null
  upstream: string | null
  ahead: number
  behind: number
  changes: Array<{
    path: string
    origPath?: string
    index: string // 索引区状态码，如 M/A/D/R/./?
    worktree: string // 工作区状态码
    kind: 'modified' | 'typechange' | 'added' | 'deleted' | 'renamed' | 'copied' | 'unmerged' | 'untracked' | 'ignored'
    staged: boolean
  }>
}
```

### 5.2 project 路由

| 方法 | 路径                    | 参数              | 说明                                                   |
| ---- | ----------------------- | ----------------- | ------------------------------------------------------ |
| GET  | `/api/project/pwd`      | —                 | 活动项目绝对路径                                       |
| POST | `/api/project/select`   | body `{project}`  | 切换活动项目                                           |
| GET  | `/api/project/list`     | —                 | 项目列表 + 各自 status（非 git 仓库时 `status: null`） |
| GET  | `/api/project/ls`       | query `{path?}`   | 目录列表（`fs.readdir` + `stat`，目录优先）            |
| GET  | `/api/project/explorer` | query `{path?}`   | 在系统文件管理器打开                                   |
| GET  | `/api/config`           | query `{global?}` | `git config -l [--global]` → 对象                      |

### 5.3 status 路由

| 方法 | 路径          | 参数                   | 说明                            |
| ---- | ------------- | ---------------------- | ------------------------------- |
| GET  | `/api/status` | query `{path?}`        | porcelain v2，含 ahead/behind   |
| POST | `/api/diff`   | body `{file, staged?}` | `git diff [--cached] -- <file>` |
| GET  | `/api/file`   | query `{path}`         | 读文本文件（≤1MB，二进制拒绝）  |

### 5.4 stage 路由

| 方法 | 路径                 | 参数                                                      | 说明                                               |
| ---- | -------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| POST | `/api/stage/add`     | `{paths?}`                                                | 不传 `paths` 时 `git add -A`                       |
| POST | `/api/stage/unstage` | `{paths}`                                                 | `git reset -q HEAD -- <paths>`                     |
| POST | `/api/stage/undo`    | —                                                         | `git reset HEAD`                                   |
| GET  | `/api/stage/hidden`  | —                                                         | `git ls-files -v`，筛选 `h` 前缀                   |
| POST | `/api/stage/hide`    | `{path}`                                                  | `git update-index --assume-unchanged -- <path>`    |
| POST | `/api/stage/unhide`  | `{path}`                                                  | `git update-index --no-assume-unchanged -- <path>` |
| GET  | `/api/stash`         | —                                                         | `git stash list --format=%gd%x00%gs`               |
| POST | `/api/stash`         | `{action:'push'\|'apply'\|'pop'\|'drop', ref?, message?}` | `ref` 仅接受 `stash@{n}`                           |

### 5.5 branch 路由

| 方法 | 路径          | 参数                                  | 说明                                             |
| ---- | ------------- | ------------------------------------- | ------------------------------------------------ |
| GET  | `/api/branch` | —                                     | `git branch --format=%(HEAD)%00%(refname:short)` |
| POST | `/api/branch` | `{action, name?, from?, to?, force?}` | `switch` / `create` / `rename` / `delete`        |

`create` 用 `git switch -c <name> [from]`；`delete` 默认 `-d`，`force` 时 `-D`。

### 5.6 commit / log 路由

| 方法 | 路径          | 参数                                            | 说明                                                     |
| ---- | ------------- | ----------------------------------------------- | -------------------------------------------------------- |
| POST | `/api/commit` | `{message, date?, gpg?, signOff?, allowEmpty?}` | message 走 `-F -`；`date` 同时设置 author/committer date |
| GET  | `/api/log`    | query `{size?, skip?, ref?}`                    | `--pretty=format:...%x00`，单条记录用 `%x1e` 分隔        |
| GET  | `/api/graph`  | query `{max?}`                                  | `git log --graph --oneline --decorate --all`             |
| GET  | `/api/show`   | query `{ref, path?}`                            | `git show <ref>[:path]`，输出上限 1MB                    |
| POST | `/api/reset`  | `{mode:'soft'\|'mixed'\|'hard', ref}`           | `git reset --<mode> <ref>`                               |

`/api/show` 的 `path` 先过 `resolveSafe`，再转成 `/` 分隔的仓库相对路径；`ref` 过 `assertRef`。

### 5.7 remote 路由

| 方法 | 路径                | 参数                                       | 说明                                               |
| ---- | ------------------- | ------------------------------------------ | -------------------------------------------------- |
| GET  | `/api/remote`       | query `{project?}`                         | `git remote -v` 解析成 `{name, fetchUrl, pushUrl}` |
| POST | `/api/remote/fetch` | `{remote?, prune?}`                        | 超时 120s                                          |
| POST | `/api/remote/pull`  | `{remote?, branch?, rebase?}`              | 超时 180s；传 `branch` 必须同时传 `remote`         |
| POST | `/api/remote/push`  | `{remote?, branch?, force?, setUpstream?}` | `force` 使用 `--force-with-lease`，超时 180s       |

### 5.8 ssh / gpg 路由

| 方法 | 路径             | 参数                   | 说明                                                       |
| ---- | ---------------- | ---------------------- | ---------------------------------------------------------- |
| GET  | `/api/ssh/agent` | —                      | 启动/复用 agent，加载配置的私钥，返回已加载 key            |
| POST | `/api/ssh/test`  | —                      | `ssh-add -l` 验证，`exit 1` 表示 agent 正常但没有 key      |
| GET  | `/api/ssh/key`   | —                      | 返回私钥路径、是否存在、允许目录                           |
| POST | `/api/ssh/key`   | `{path: string\|null}` | 设置/清除私钥；路径必须位于 `~/.ssh` 内且是真实文件        |
| GET  | `/api/gpg/keys`  | query `{project?}`     | 解析 `gpg --list-keys --with-colons`，附 `user.signingkey` |

agent 状态（`SSH_AUTH_SOCK` / `SSH_AGENT_PID`）和私钥路径持久化在 `~/.lyrieek-git/ssh.json`。
Windows 上 `ssh-agent` 是系统服务，没有 `SSH_AUTH_SOCK`，启动失败时返回明确 message 而不是 500。

### 5.9 项目管理

| 方法   | 路径               | 参数                               | 说明                                    |
| ------ | ------------------ | ---------------------------------- | --------------------------------------- |
| POST   | `/api/project/add` | `{path, name?}`                    | 校验目录存在且是 git 仓库，名称不可重复 |
| DELETE | `/api/project`     | `{name}`                           | 至少保留一个项目；删除选中项时自动切换  |
| PATCH  | `/api/project`     | `{name, tags?, languages?, lang?}` | 修改项目元数据                          |

### 5.10 命令审计日志

`runGit` 每次执行后都会记录一条：

```ts
{
  time: string // ISO 时间
  command: string // git status --porcelain=v2 ...
  cwd: string
  exitCode: number // -1 表示进程启动失败
  durationMs: number
}
```

- 内存保留最近 1000 条，追加写入 `~/.lyrieek-git/commands.log`（JSONL）。
- 每 200 次追加压缩一次文件，避免无限增长。
- 日志写入失败不会影响 git 命令本身。
- `GET /api/command-log?limit=200` 返回最新在前。

前端在侧栏新增「命令」标签页展示时间、命令、cwd、退出码和耗时。

### 5.11 假定不变（assume-unchanged）前端

- 改动列表的每一行支持右键，菜单项「假定不变」调用 `POST /api/stage/hide`。
- 未跟踪/忽略文件禁用该菜单项，并提示「仅跟踪文件可用」。
- 工具栏「假定不变 (n)」按钮：`n = 0` 时禁用；`n > 0` 时打开可搜索 Popover。
- Popover 每行有 `×` 按钮，调用 `POST /api/stage/unhide`。

### 5.12 stash 前端

- `GET /api/stash` 与 `POST /api/stash` 已由后端提供，前端新增 `StashPanel`。
- `StashPanel` 提供 `Push`（message 可配）/ `Apply` / `Pop` / `Drop`。
- Push 使用 `git stash push -m <message>`；Pop 等价 `git stash pop <ref>`；Drop 等价 `git stash drop <ref>`。

### 5.13 reset 前端

- `ResetBox` 提供 `软回退`（`git reset --soft <ref>`）与 `硬回退`（`git reset --hard <ref>`）。
- 回退目标可填写 ref（默认 `HEAD`）。

### 5.14 tooltip

- 新增自定义 `src/components/Tooltip.tsx`，用于替代浏览器原生 `title`。
- 内容结构：`title` + `description` + `command`。
- `description` 支持 ReactNode，可包含 `<strong>` / `<em>` / `<code>` 等富文本。
- 当前接入：Stash（Push/Apply/Pop/Drop）、Reset（Soft/Hard）、Commit、Stage toggle。

## 6. 后续

### 6.1 流式输出（可选）

push/pull/fetch/commit（GPG 签名）可能长时间无输出。两种方案：

1. **SSE**：`GET /api/remote/stream`，用 `reply.raw` 逐行写 `data:`。
2. **WebSocket**：`@fastify/websocket`，保留旧版的广播能力（多标签页同步）。

当前 remote 接口是同步版本（fetch 120s，pull/push 180s），流式输出优先级低于功能接口。

### 6.2 前端接入

后端接口已可用，前端目前接入了项目、状态、diff、stage、branch、commit/log、remote 工具栏、命令日志，以及 assume-unchanged 的右键菜单和工具栏 Popover。
以下界面还没做：

- stash 列表与 push/apply/pop/drop 操作。
- graph/show/reset 视图。
- ssh-agent / 私钥 / GPG 设置页。
- 项目添加、删除、编辑。

### 6.3 接口测试

目前用 curl 手动验证，后续补 `node:test`：

- 参数白名单：`assertRef` / `assertBranch` / `assertRemote` / `resolveSafe`。
- porcelain v2 解析（重命名、未合并、untracked）。
- 临时仓库上的 stage/branch/commit/reset 流程。

## 7. 旧 → 新 对照

| old-vue2                  | 新接口                         | 备注                 |
| ------------------------- | ------------------------------ | -------------------- |
| `GET /pwd`                | `GET /api/project/pwd`         |                      |
| `POST /cd`                | `POST /api/project/select`     | 不再 chdir           |
| `GET /projects`           | `GET /api/project/list`        |                      |
| `GET /ls`                 | `GET /api/project/ls`          | `fs` 替代 GNU `ls`   |
| `GET /explorer`           | `GET /api/project/explorer`    |                      |
| `POST /config`            | `GET /api/config`              | GET 语义更合适       |
| `GET /status`             | `GET /api/status`              | porcelain v2         |
| `POST /diff`              | `POST /api/diff`               | 增加 `staged`        |
| `GET /viewFile`           | `GET /api/file`                | 限 1MB / 拒二进制    |
| `GET /addAll`             | `POST /api/stage/add`          |                      |
| `POST /addItem`           | `POST /api/stage/add`          | 传 `paths`           |
| `POST /recallItem`        | `POST /api/stage/unstage`      |                      |
| `GET /undo`               | `POST /api/stage/undo`         |                      |
| `POST /update-index`      | `POST /api/stage/hide\|unhide` | 拆成明确动作         |
| `POST /stash`             | `GET/POST /api/stash`          | 读写分开             |
| `GET /branch`             | `GET /api/branch`              | 结构化输出           |
| `POST /checkout`          | `POST /api/branch`             | `action` 区分        |
| `POST /commit`            | `POST /api/commit`             | message 走 stdin     |
| `GET /log`                | `GET /api/log`                 | 自定义分隔符         |
| `GET /graph`              | `GET /api/graph`               |                      |
| `POST /reset`             | `POST /api/reset`              | 支持 soft/mixed/hard |
| `POST /fetch\|pull\|push` | `POST /api/remote/*`           |                      |
| `GET /ssh-agent` 等       | `/api/ssh/*`                   |                      |
| `GET /gpg/view`           | `GET /api/gpg/keys`            |                      |
| `WS /`                    | `WS /api/ws`（待定）           | 多端同步             |
| `GET /npmFund`            | 删除                           | 与 Git 无关          |
| `GET /exclude`            | 删除 / 待定                    | 旧版是空实现         |

## 8. 相对旧实现修正的问题

| 问题         | 旧实现                                                                 | 新方案                             |
| ------------ | ---------------------------------------------------------------------- | ---------------------------------- |
| 子命令拼错   | `execa('git checkout', ['-b', ...])`，会把 `git checkout` 当可执行文件 | `runGit(['checkout', '-b', ...])`  |
| 全局 cwd     | `process.chdir()`，多客户端互相干扰                                    | 每请求 `cwd`                       |
| 文本解析脆弱 | 解析 `On branch` / `up to date`                                        | `--porcelain=v2 --branch -z`       |
| 平台依赖     | 依赖 GNU `ls` 列格式                                                   | `fs.readdir` + `stat`              |
| 注入面       | shell 拼接、手动加引号                                                 | 数组传参 + stdin                   |
| 响应不统一   | 直接返回 execa 对象 / 202 / 204                                        | `{ok, data}` / `{ok:false, error}` |
| CORS 全开    | `Access-Control-Allow-Origin: *`                                       | 同源，无需 CORS                    |

## 9. 安全清单

- [x] 路径穿越防护（`resolveSafe`）
- [x] 不使用 shell 执行
- [x] 文件读取大小/二进制限制
- [x] `stash ref`、`branch name`、`ref` 等参数白名单校验（`lib/refs.ts`，revision 允许 `~`/`^`，分支名不允许）
- [x] push/fetch 的 remote 与 ref 校验（`assertRemote` / `assertRef`）
- [x] 私钥路径限制在 `~/.ssh` 内，并校验 realpath 防符号链接逃逸

## 10. 里程碑

| 阶段 | 内容                                   | 状态    |
| ---- | -------------------------------------- | ------- |
| M1   | `lib/*` + `project` + `status` 路由    | ✅ 完成 |
| M2   | `stage` + `branch`                     | ✅ 完成 |
| M3   | `commit` + `log` + `show` + `reset`    | ✅ 完成 |
| M4   | `remote` + `ssh` + `gpg`               | ✅ 完成 |
| M5   | 流式输出、WebSocket 多端同步           | 待开始  |
| M6   | 接口测试（curl / node:test）           | 进行中  |
| M7   | 命令日志 + 假定不变 UI                 | ✅ 完成 |
| M8   | stash 前端 + reset 软/硬回退 + tooltip | ✅ 完成 |

## 11. 本地验证

```bash
pnpm dev
curl http://127.0.0.1:1576/api/health
curl http://127.0.0.1:1576/api/project/pwd
curl http://127.0.0.1:1576/api/status
curl "http://127.0.0.1:1576/api/file?path=package.json"

curl http://127.0.0.1:1576/api/branch
curl http://127.0.0.1:1576/api/remote
curl http://127.0.0.1:1576/api/graph
curl "http://127.0.0.1:1576/api/show?ref=HEAD&path=package.json"
curl http://127.0.0.1:1576/api/stage/hidden
curl http://127.0.0.1:1576/api/gpg/keys
curl http://127.0.0.1:1576/api/command-log?limit=20
curl -X POST http://127.0.0.1:1576/api/ssh/test
```

push/pull 需要本机已有对应 remote 的凭据；服务器端没有 TTY，缺少凭据时会返回 `GitError` 而不是挂起。

提交前至少跑：

```bash
pnpm lint && pnpm build-base
```
