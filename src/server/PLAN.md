# 服务端规划（PLAN）

> 本文件记录 `lyrieek-git` Fastify 服务端的架构约定、已完成模块与接口清单，以及下一阶段服务端待实现重点。产品级完整路线图见根目录 [`PLAN.md`](../../PLAN.md)。

---

## 1. 目标与技术栈

- 前后端同源：单个 Fastify 进程同时提供 `/api/*` 和 Vite 构建的 SPA（开发时以中间件挂载支持 HMR，打包模式通过 `dist/win/vite.config.json` 定位静态资源）。
- 用 `execa` 数组传参薄封装 Git 命令，杜绝全局 `cwd`、shell 拼接与脆弱文本解析。
- 前端（React）只通过 `src/api.ts` 调用 `/api/*`，不直接访问文件系统。

| 层     | 选型                                              |
| ------ | ------------------------------------------------- |
| 服务   | Fastify 5 + `@fastify/vite` 10                    |
| 子进程 | `execa` 10（数组传参，无 shell）                  |
| 语言   | TypeScript（`tsconfig.node.json`，NodeNext，ESM） |
| 规范   | `oxfmt` + `oxlint`（`pnpm lint`）                 |

默认监听：`0.0.0.0:1576`。

---

## 2. 目录结构

```text
src/server/
  index.ts                 # 启动、Vite 挂载、路由注册、统一错误处理
  api-git.ts               # GET /api/health
  PLAN.md                  # 本文件
  lib/
    branch-overview.ts     # 分支总览、重叠分析、合并冲突预检、远程更新探测
    command-log.ts         # git 命令审计日志（内存 + ~/.lyrieek-git/commands.log）+ 参数解析重跑
    commit-diff.ts         # commit 摘要、按文件 diff、上下文行读取
    errors.ts              # HttpError
    fs-browse.ts           # 磁盘根目录、目录浏览、Git 仓库递归扫描
    git.ts                 # runGit / GitError
    git-env.ts             # Git 环境变量读取与单次变量清理
    gitmoji-stats.ts       # 提交消息 Gitmoji 提取、匹配与频率统计
    gpg.ts                 # gpg --list-keys 与提交签名可用性预检（OpenPGP / SSH）
    http.ts                # ok() / fail()
    log.ts                 # 日志查询、高级筛选汇总（时间/季度/作者/Gitmoji）
    paths.ts               # resolveSafe / PathError
    project-icon.ts        # 项目图标自动扫描
    refs.ts                # assertRef / assertBranch / assertRemote
    remote-web.ts          # GitHub/GitLab 等远端 Web URL 解析
    repo-meta.ts           # 行数/换行符检测、提交默认配置读取与提升全局、进行中状态、文件最后提交
    repo-size.ts           # 仓库与 .git 目录体积分解
    repo-stats.ts          # 仓库文件/行数/扩展名/目录/最大文件统计
    settings.ts            # ~/.lyrieek-git/projects.json 项目列表与作者别名持久化
    ssh.ts                 # ssh-agent / ssh-add 封装、~/.ssh 私钥路径安全校验与状态持久化
    staged-signals.ts      # 暂存区/工作区 Diff 特征提取（用于 Gitmoji 推荐）
    status.ts              # git status --porcelain=v2 --branch -z 解析
    ui-settings.ts         # ~/.lyrieek-git/settings.json UI 偏好持久化与归一化
  routes/
    project.ts             # 项目 CRUD、扫描、目录浏览、体积/统计/图标、config、env、UI settings
    status.ts              # status、diff、file、file-lines、file-commit、delete
    stage.ts               # add/unstage/undo/hidden/hide/unhide/stash
    branch.ts              # 分支 CRUD、merge/rebase、upstream、remote 同步、总览/对比/批量删除
    commit.ts              # commit、show、staged-signals、commit 详情与文件统计、reset
    log.ts                 # log、filters、gitmoji-stats、author-aliases、graph
    remote.ts              # remote CRUD、fetch/pull/push
    ssh.ts                 # ssh-agent、ssh key、gpg check/keys
    command-log.ts         # 命令审计日志查询与重跑
```

---

## 3. 全局约定

### 3.1 URL 与响应格式

- 业务接口一律 `/api/...`，`/` 交给 `@fastify/vite` 返回 `index.html`。
- 成功：`{ "ok": true, "data": ... }`
- 失败：`{ "ok": false, "error": { "message": "...", "command"?, "stdout"?, "stderr"?, "exitCode"? } }`

### 3.2 项目上下文（无全局 `cwd`）

- **永不调用 `process.chdir()`**。
- 活动项目与列表保存在 `~/.lyrieek-git/projects.json`（可通过 `LYRIEEK_GIT_HOME` 覆盖数据目录）。
- 每条 git 命令均显式传入 `cwd`：`runGit(args, { cwd })`。

### 3.3 错误映射与安全边界

| 错误        | HTTP                | 说明                                |
| ----------- | ------------------- | ----------------------------------- |
| `GitError`  | 400                 | 附带 command/stdout/stderr/exitCode |
| `PathError` | 400                 | 路径越出项目根目录                  |
| `HttpError` | `statusCode ?? 400` | 业务校验错误                        |
| 其他        | `statusCode ?? 500` | 记录日志后返回 `message`            |

- 所有用户路径经过 `resolveSafe(base, rel)` 拦截穿越。
- 禁止 `shell: true` 与字符串拼接命令；自由文本（如 commit message）走 stdin（`-F -`）。
- 分支、revision、remote 统一经过 `assertBranch` / `assertRef` / `assertRemote`。
- 私钥路径限制在 `~/.ssh` 内并通过 `realpathSync` 防符号链接逃逸（见 `lib/ssh.ts`）。

---

## 4. 已完成接口清单

### 4.1 基础与项目（`api-git.ts` / `routes/project.ts`）

| 方法   | 路径                        | 说明                                      |
| ------ | --------------------------- | ----------------------------------------- |
| GET    | `/api/health`               | 健康检查                                  |
| GET    | `/api/project/pwd`          | 当前项目绝对路径                          |
| GET    | `/api/project/list`         | 项目列表（含存在性检测与状态）            |
| POST   | `/api/project/select`       | 切换活动项目                              |
| POST   | `/api/project/add`          | 添加项目（校验目录与 Git 仓库）           |
| DELETE | `/api/project`              | 删除项目                                  |
| PATCH  | `/api/project`              | 更新项目 tags / languages / lang          |
| GET    | `/api/project/size`         | 仓库与 `.git` 目录体积细分                |
| GET    | `/api/project/stats`        | 文件/行数/扩展名/目录/最大文件统计        |
| GET    | `/api/project/extras`       | 身份、提交默认设置、进行中状态等          |
| POST   | `/api/project/extras/promote` | 将 local 的 gpgsign/signoff 提升为 global |
| GET    | `/api/project/icon`         | 自动识别项目图标                          |
| GET    | `/api/project/meta`         | 仓库元信息（含 remote Web URL）           |
| GET    | `/api/project/fs/roots`     | 磁盘/根目录列表                           |
| GET    | `/api/project/fs/dirs`      | 子目录浏览                                |
| POST   | `/api/project/fs/scan`      | 递归扫描 Git 仓库                         |
| GET    | `/api/project/ls`           | 项目内目录列表                            |
| GET    | `/api/project/explorer`     | 在系统文件管理器打开                      |
| GET    | `/api/config`               | 读取 git config（local / global）         |
| GET    | `/api/config/groups`        | 分组读取 local / global config            |
| GET    | `/api/config/explorer`      | 在文件管理器打开配置文件                  |
| POST   | `/api/config`               | 新增/修改 config 项                       |
| POST   | `/api/config/delete`        | 删除 config 项                            |
| GET    | `/api/config/env`           | 读取 Git 相关环境变量                     |
| POST   | `/api/config/env`           | 设置环境变量                              |
| POST   | `/api/config/env/delete`    | 删除环境变量                              |
| GET    | `/api/settings/ui`          | 读取 UI 偏好（Gitmoji / 历史筛选）        |
| POST   | `/api/settings/ui`          | 局部更新 UI 偏好                          |
| GET    | `/api/settings/ui/explorer` | 在文件管理器定位 `settings.json`          |

### 4.2 工作区与暂存（`routes/status.ts` / `routes/stage.ts`）

| 方法 | 路径                    | 说明                                       |
| ---- | ----------------------- | ------------------------------------------ |
| GET  | `/api/status`           | porcelain v2 状态                          |
| POST | `/api/diff`             | 工作区/暂存区单文件 diff                   |
| GET  | `/api/file`             | 读文本文件（≤1MB，拒二进制）               |
| GET  | `/api/file/lines`       | 按行读取工作区文件（用于 Diff 上下文展开） |
| GET  | `/api/diff/file-commit` | 文件最后一次提交信息                       |
| POST | `/api/file/delete`      | 删除工作区文件                             |
| POST | `/api/stage/add`        | 暂存指定文件或全量                         |
| POST | `/api/stage/unstage`    | 取消暂存                                   |
| POST | `/api/stage/undo`       | `git reset HEAD`                           |
| GET  | `/api/stage/hidden`     | `assume-unchanged` 列表                    |
| POST | `/api/stage/hide`       | 标记 `assume-unchanged`                    |
| POST | `/api/stage/unhide`     | 取消 `assume-unchanged`                    |
| GET  | `/api/stash`            | Stash 列表                                 |
| POST | `/api/stash`            | Stash `push` / `apply` / `pop` / `drop`    |

### 4.3 分支（`routes/branch.ts`）

| 方法 | 路径                        | 说明                                                                 |
| ---- | --------------------------- | -------------------------------------------------------------------- |
| GET  | `/api/branch`               | 本地/远程分支及 ahead/behind/merged 详情                             |
| POST | `/api/branch`               | `switch`/`detach`/`create`/`rename`/`delete`/`merge`/`rebase`/`set-upstream`/`unset-upstream`/`delete-remote`/`sync-remote`/`pull-remote-local`/`set-description` |
| GET  | `/api/branch/overview`      | 分支总览与生命周期时间线                                             |
| GET  | `/api/branch/overlap`       | 双分支改动重叠分析                                                   |
| GET  | `/api/branch/merge-check`   | 合并冲突预检                                                         |
| POST | `/api/branch/remote-check`  | 远程分支更新探测                                                     |
| POST | `/api/branch/batch-delete`  | 批量删除分支（含 `.git` 空间释放统计）                               |
| GET  | `/api/branch/compare`       | 双分支提交与文件对比                                                 |

### 4.4 提交、日志与命令审计（`routes/commit.ts` / `routes/log.ts` / `routes/command-log.ts`）

| 方法 | 路径                        | 说明                                                           |
| ---- | --------------------------- | -------------------------------------------------------------- |
| POST | `/api/commit`               | 提交（`-F -`、`gpg`、`signOff`、`allowEmpty`、`amend`、`noVerify`、作者与时间覆盖） |
| GET  | `/api/show`                 | `git show <ref>[:path]`                                        |
| GET  | `/api/commit/staged-signals`| 分析暂存区/工作区 Diff 特征（Gitmoji 推荐）                    |
| GET  | `/api/commit/summary`       | 提交详情摘要与文件列表                                         |
| GET  | `/api/commit/file-diff`     | 提交内单文件 diff                                              |
| GET  | `/api/commit/file-lines`    | 提交内文件上下文行读取                                         |
| GET  | `/api/commit/file-stats`    | 提交内文件行数/换行符统计                                      |
| POST | `/api/reset`                | `git reset --soft\|mixed\|hard <ref>`                          |
| GET  | `/api/log`                  | 分页与多维筛选日志（时间、作者、Gitmoji）                      |
| GET  | `/api/log/filters`          | 日志筛选汇总（作者、时间、季度、Gitmoji）                      |
| GET  | `/api/log/gitmoji-stats`    | Gitmoji 仓库高频统计                                           |
| PUT  | `/api/log/author-aliases`   | 保存项目作者合并别名                                           |
| GET  | `/api/graph`                | 文本 ASCII 提交图                                              |
| GET  | `/api/command-log`          | 查询最近命令审计记录                                           |
| POST | `/api/command-log/rerun`    | 安全重跑历史命令                                               |

### 4.5 远端与认证（`routes/remote.ts` / `routes/ssh.ts`）

| 方法   | 路径                | 说明                                           |
| ------ | ------------------- | ---------------------------------------------- |
| GET    | `/api/remote`       | Remote 列表                                    |
| POST   | `/api/remote/add`   | 新增 Remote                                    |
| PATCH  | `/api/remote`       | 修改/重命名 Remote                             |
| DELETE | `/api/remote`       | 删除 Remote                                    |
| POST   | `/api/remote/fetch` | `git fetch`（支持 `prune`）                    |
| POST   | `/api/remote/pull`  | `git pull`（支持 `rebase`）                    |
| POST   | `/api/remote/push`  | `git push`（支持 `--force-with-lease`、`-u`）  |
| GET    | `/api/ssh/agent`    | 启动/复用 agent，加载已选私钥并列出 keys       |
| POST   | `/api/ssh/test`     | `ssh-add -l` 验证                              |
| GET    | `/api/ssh/key`      | 获取当前私钥路径与 `~/.ssh` 目录               |
| POST   | `/api/ssh/key`      | 设置/清除私钥路径（校验位于 `~/.ssh` 内）      |
| GET    | `/api/gpg/check`    | 校验仓库当前 GPG / SSH 签名是否可用            |
| GET    | `/api/gpg/keys`     | 列出本机 GPG 密钥与 `user.signingkey`          |

---

## 5. 待实现重点

### 5.1 `.ssh` 私钥 / 配置切换（⭐ 明日优先）

- **现状痛点**：`lib/ssh.ts` 和 `routes/ssh.ts` 目前仅支持手工传入单个全局 `keyPath`，存在三个关键缺口：
  1. 无法列出 `~/.ssh` 下有哪些可切换的私钥文件；
  2. 无法按仓库隔离切换（多账号场景如个人 GitHub / 工作 GitLab 容易互相干扰）；
  3. Windows 上 `ssh-agent` 系统服务与 Git 自带 OpenSSH 的行为可能不一致，仅依赖 `ssh-add` 不一定对 `git fetch/pull/push` 生效。
- **建议服务端设计**：
  1. **扫描 `~/.ssh` 可用私钥**：新增 `listSshKeyFiles()`（`lib/ssh.ts`）与 `GET /api/ssh/keys`。
     - 过滤非私钥文件（排除 `*.pub`、`known_hosts*`、`authorized_keys`、`config*`、`environment` 及目录）；
     - 返回 `{ name, path, hasPublicKey, mtime, isCurrent }`（仅读取文件名与元数据，**绝不读取或回传私钥正文**；`fingerprint`/`comment` 可按需从同名 `.pub` 提取）。
  2. **支持全局默认 + 按项目绑定切换**：
     - 在 `~/.lyrieek-git/ssh.json` 中扩展 `projectKeys?: Record<string, string>`（或写入 `projects.json`），支持 `POST /api/ssh/key` 接收可选 `project` 参数：
       - 传 `project`：设置/清除该项目的绑定私钥（未绑定时回退到全局 `keyPath`）；
       - 不传 `project`：更新全局默认 `keyPath`。
     - 可选扩展：支持读取 `~/.ssh/config`（或 `~/.ssh/config.*`）中的 `Host` 列表，方便只读预览与切换配置文件。
  3. **让切换真正对 Git 远端命令生效（核心）**：
     - 新增辅助函数 `resolveGitSshEnv(projectPath)`，在 `remote.ts`（`fetch`/`pull`/`push`）及 `branch-overview.ts`（`checkRemoteBranchUpdates`）调用 `runGit` 时注入 `GIT_SSH_COMMAND`：
       - 使用 `ssh -i "<resolvedKeyPath>" -o IdentitiesOnly=yes`（如选用指定 config 文件则附加 `-F "<resolvedConfigPath>"`）；
       - 路径必须再次经过 `resolveKeyPath()` 校验且正确处理含空格/反斜杠路径（Windows 下注意 Git for Windows `ssh.exe` 对 `/` 分隔符最友好）；
       - 若项目与全局均未指定，则不覆盖用户原有 `GIT_SSH_COMMAND` 或系统默认行为。
  4. **连通性探测**：扩展 `POST /api/ssh/test`，支持可选指定 `keyPath` / `project` / `remote` 进行测试（除 `ssh-add -l` 外，可选执行 `git ls-remote --heads <remote>` 或 `ssh -T` 验证实际鉴权）。
- **前端对接**：在 `SettingsModal` 新增「SSH / GPG」标签页（展示 `~/.ssh` 私钥下拉/列表、一键切换全局或当前项目私钥、一键测试、以及本机 GPG 密钥切换）。

### 5.2 其余待补齐接口

| 模块 | 规划接口 | 说明 |
| ---- | -------- | ---- |
| 放弃改动 | `POST /api/stage/discard` | `git restore --worktree -- <paths>` |
| Hunk 暂存 | `POST /api/stage/patch` | stdin 传入 patch，执行 `git apply --cached` / `-R` |
| Cherry-pick / Revert | 扩展 `commit.ts` / `branch.ts` | 支持操作及 `--continue`/`--skip`/`--abort` |
| Tag 管理 | `GET/POST/DELETE /api/tag` | 列表、创建轻量/附注标签、删除、推送 |
| Reflog | `GET /api/reflog` | 引用日志查询，配合恢复闭环 |
| 本地归档与元数据 | DuckDB 适配器 + `/api/archive/*` / `/api/commit/meta` | 历史统计快照、删除分支归档、本地 Commit 覆盖（`links`/`tags`/`report`），详见根目录 `PLAN.md` P1 |
| 流式输出（M5） | `GET /api/remote/stream` (SSE) | 长耗时 `fetch`/`pull`/`push`/GPG 进度输出与取消 |
| 自动化测试（M6） | `node:test` 测试套件 | 安全边界、解析器与临时仓库 E2E 流程 |

---

## 6. 里程碑

| 阶段 | 内容                                                         | 状态     |
| ---- | ------------------------------------------------------------ | -------- |
| M1   | `lib/*` + `project` + `status` 路由                          | ✅ 完成  |
| M2   | `stage` + `branch`（含总览/对比/批量删除/Merge/Rebase）      | ✅ 完成  |
| M3   | `commit` + `log` + `show` + `reset`                          | ✅ 完成  |
| M4   | `remote`（含 CRUD）+ `ssh` 基础 + `gpg`（含可用性预检）      | ✅ 完成  |
| M5   | 流式输出（SSE）、WebSocket 多端同步                          | 待开始   |
| M6   | 接口与安全边界测试（`node:test`）                            | 待开始   |
| M7   | 命令审计日志（含重跑）+ 假定不变 UI                          | ✅ 完成  |
| M8   | stash 前端 + reset 软/硬回退 + tooltip + 仓库统计 + 作者去重 | ✅ 完成  |
| M9   | Gitmoji 频率统计、Diff 特征推荐与 UI 偏好持久化              | ✅ 完成  |
| M10  | **`.ssh` 私钥/配置扫描与按项目切换（含 `GIT_SSH_COMMAND` 注入）** | ⏭️ 明日优先 |
| M11  | DuckDB 本地归档与 Commit 覆盖元数据层                        | 规划中   |

---

## 7. 本地验证

```bash
pnpm dev
curl http://127.0.0.1:1576/api/health
curl http://127.0.0.1:1576/api/status
curl http://127.0.0.1:1576/api/ssh/key
curl http://127.0.0.1:1576/api/gpg/check
curl http://127.0.0.1:1576/api/command-log?limit=20

# 提交前检查
pnpm lint && pnpm build-base
```
