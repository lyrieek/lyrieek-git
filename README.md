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
- `pnpm build-win`：产出 `dist/win` 便携包（含 `server.mjs`、`start.cmd`），可在已安装 Node.js 的 Windows 电脑上直接运行，无需 `node_modules`。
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

## 操作说明

### Reset（回退）

点击「软回退」或「硬回退」时会弹出确认对话框：

- **没有未推送的提交**（`ahead = 0`）：提示重置是安全的，即使重置后，提交记录仍保留在 `reflog` 中，可通过 `git reflog` 找回并 `git merge` 回来。
- **有未推送的提交**（`ahead > 0`）：告知风险，重置会让这些提交脱离分支历史，若未推送到远程可能难以找回。但提交对象仍在 `reflog` 中一段时间，可尝试 `git reflog` + `git merge` 挽回。
- 对话框提供 **执行** 与 **取消** 两个大按钮，以及可选的 **`-f 强制执行`** 复选框（仅本次操作有效）。

### Commit（提交）

提交区提供 **`-f 强制提交`** 复选框。该复选框在**每次提交成功后自动取消勾选**，避免误触后下次提交仍带 force 参数，这是 GUI 中容易踩的坑，特意做成一次性。

包名 `lyrieek-git`（https://www.npmjs.com/package/lyrieek-git），`files` 白名单只打包 `dist/win`、`README.md`、`LICENSE`。安装后可通过 `lyrieek-git` 命令启动。



AGPL-3.0，详见 [LICENSE](./LICENSE)。
