# lyrieek-git

Git 的 Web 可视化界面。

- 前端：React 19 + TypeScript + Vite
- 后端：Fastify + `@fastify/vite`（前后端同源，开发时 Vite 以中间件挂载并支持 HMR）

## 开发

```bash
pnpm install
pnpm dev
```

- `pnpm dev`：`tsx watch` 监听 `src/server` 并重启，端口 `1576`。
- `pnpm build-base`：`tsc -b && vite build`，产物输出到 `dist/client`。
- `pnpm build-win`：产出 `dist/win` 便携包（含 `server.mjs`、前端静态资源与 `start.cmd`），可在已安装 Node.js 的 Windows 电脑上直接运行，无需 `node_modules`。
- `pnpm start`：运行 `dist/win/server.mjs`（需先 `pnpm build-win`）。
- `pnpm lint`：`oxfmt src --check && oxlint src`。

## 技术栈

- 后端：Fastify，`@fastify/vite`
- 前端：React 19，TypeScript，Vite
- 代码规范：oxfmt + oxlint

## 发布

```bash
npm login            # 登录 npmjs(需 2FA 时按提示输入 OTP)
pnpm build-win       # prepublishOnly 也会自动跑这一步
npm publish
```

包名 `lyrieek-git`（https://www.npmjs.com/package/lyrieek-git），`files` 白名单只打包 `dist/win`、`README.md`、`LICENSE`。安装后可通过 `lyrieek-git` 命令启动。

## 操作说明

### Reset（回退）

点击「软回退」或「硬回退」时会弹出确认对话框：

- **没有未推送的提交**（`ahead = 0`）：提示重置是安全的，即使重置后，提交记录仍保留在 `reflog` 中，可通过 `git reflog` 找回并 `git merge` 回来。
- **有未推送的提交**（`ahead > 0`）：告知风险，重置会让这些提交脱离分支历史，若未推送到远程可能难以找回。但提交对象仍在 `reflog` 中一段时间，可尝试 `git reflog` + `git merge` 挽回。
- 对话框提供 **取消** 与 **执行软回退 / 执行硬回退**（文案随回退模式变化）两个按钮，以及可选的 **`-f 强制执行`** 复选框。`-f` 每次打开确认框默认不勾选，仅本次操作有效。
- 检测不到远程分支（无 upstream）时，还会额外提示本次为本地操作，不影响任何远程仓库。

### Commit（提交）

提交区提供 **`-f 强制提交`** 复选框。该复选框在**每次提交成功后自动取消勾选**，避免误触后下次提交仍带 force 参数，这是 GUI 中容易踩的坑，特意做成一次性。

### 代码统计功能

点击底部状态栏「仓库总大小」右侧的 **统计** 按钮，弹出仓库统计面板（点 **重新统计** 可刷新，按 `Esc` 或点击遮罩关闭）。后端通过 `GET /api/project/stats` 执行 `git ls-files --cached -z` 列出已跟踪文件，逐个流式读取其当前工作区内容进行简单统计：

- **概览**：跟踪文件数（文本 / 二进制 / 缺失）、总行数（按 `\n` 计数，末行无换行也算一行，空文件为 0 行）、跟踪文件大小、文本文件平均行数、扩展名种类数。
- **仓库体积构成**：`.git`、跟踪文件、未跟踪、忽略文件四部分的大小与占比条（与状态栏仓库总大小口径一致）；点击下方图例标签可切换该项是否加入构成条，隐藏后按可见项重新计算占比（如隐藏占比过大的忽略文件，以便看清其余部分）。
- **跟踪代码行数构成**：按扩展名行数分段的堆叠进度条（行数最多的扩展名单独分段，其余合并为「其他」），图例标签同样可点击切换分段并按可见项重新计算。
- **按扩展名**：各扩展名的文件数、行数、大小及占比条，可切换按行数 / 文件数 / 大小排序。
- **按顶层目录 / 最大文件**：各顶层目录的行数、文件数与大小排行，以及占用最大的文件（Top 10）。

统计范围与口径注意：

- 仅统计已跟踪文件；未跟踪、被忽略文件不计入行数与数量（仅出现在体积构成中），新建文件需先 `git add` 纳入跟踪后才会统计，已修改的已跟踪文件按当前工作区内容统计。
- 内容含 NUL 字节的文件按二进制处理：计入文件数与大小，不计行数。
- 已跟踪但工作区中缺失的文件（如已删除未暂存）单独计入缺失数，不计大小与行数。

## 许可证

AGPL-3.0，详见 [LICENSE](./LICENSE)。
