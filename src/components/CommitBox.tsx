import Tooltip, { type TooltipItem } from './Tooltip'

interface CommitBoxProps {
  message: string
  busy: boolean
  signOff: boolean
  gpg: boolean
  force: boolean
  onChange: (value: string) => void
  onSignOff: (value: boolean) => void
  onGpg: (value: boolean) => void
  onForce: (value: boolean) => void
  onCommit: () => void
}

const signOffItem: TooltipItem = {
  title: '签名（Sign-off）',
  description: (
    <>
      在提交信息末尾追加 <code>Signed-off-by:</code> 签名行，表示对该提交承担原创者证书（DCO）责任。
    </>
  ),
  command: 'git commit -s',
}

const gpgItem: TooltipItem = {
  title: 'GPG 签名',
  description: (
    <>
      使用配置的 GPG 密钥对本次提交进行加密签名，远程仓库中将显示 <strong>Verified</strong> 标识。
    </>
  ),
  command: 'git commit -S',
}

const forceItem: TooltipItem = {
  title: '强制提交（Force）',
  description: (
    <>
      启用强制模式提交改动。为防止误触，<strong>本次提交执行后将自动取消勾选</strong>。
    </>
  ),
}

const commitItem: TooltipItem = {
  title: '提交（Commit）',
  description: (
    <>
      将暂存区（index）中的改动生成一次提交。提交信息通过 <code>git commit -F -</code> 从标准输入读取，<strong>不会拼进命令行</strong>。
    </>
  ),
  command: 'git commit -F -',
}

export default function CommitBox({ message, busy, signOff, gpg, force, onChange, onSignOff, onGpg, onForce, onCommit }: CommitBoxProps) {
  return (
    <div className="commit-box">
      <textarea value={message} onChange={(event) => onChange(event.target.value)} placeholder="提交信息…" rows={3} />
      <div className="commit-actions">
        <Tooltip item={signOffItem}>
          <label className="check">
            <input type="checkbox" checked={signOff} onChange={(event) => onSignOff(event.target.checked)} />
            Sign-off
          </label>
        </Tooltip>
        <Tooltip item={gpgItem}>
          <label className="check">
            <input type="checkbox" checked={gpg} onChange={(event) => onGpg(event.target.checked)} />
            GPG
          </label>
        </Tooltip>
        <Tooltip item={forceItem} className="force-tooltip">
          <label className="check force-check">
            <input type="checkbox" checked={force} onChange={(event) => onForce(event.target.checked)} />
            <strong>force</strong>
          </label>
        </Tooltip>
        <Tooltip item={commitItem}>
          <button type="button" className="primary" onClick={onCommit} disabled={busy || message.trim() === ''}>
            提交
          </button>
        </Tooltip>
      </div>
    </div>
  )
}
