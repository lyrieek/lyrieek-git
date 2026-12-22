import { useUiSettings } from '../../use-ui-settings'
import Tooltip, { type TooltipItem } from '../Tooltip'
import { parseCommitMessageSegments, type GitmojiEntry } from './gitmoji'
import './CommitMessageText.css'

interface CommitMessageTextProps {
  text: string
  className?: string
}

function buildTooltipItem(entry: GitmojiEntry, raw: string): TooltipItem {
  return {
    title: `${entry.emoji} ${entry.label}`,
    description: (
      <>
        <div>{entry.detail}</div>
        <div className="gitmoji-tooltip-en">{entry.description}</div>
        {entry.prefix ? (
          <div className="gitmoji-tooltip-meta">
            推荐前缀：<code>{entry.prefix}:</code>
          </div>
        ) : null}
      </>
    ),
    command: raw,
  }
}

export default function CommitMessageText({ text, className }: CommitMessageTextProps) {
  const { settings } = useUiSettings()
  const useDomTitle = settings.gitmoji.tooltipMode === 'title'
  const segments = parseCommitMessageSegments(text)

  if (segments.length === 1 && segments[0].type === 'text') {
    return className ? <span className={className}>{text}</span> : <>{text}</>
  }

  const content = segments.map((segment, index) => {
    if (segment.type === 'text') {
      return <span key={index}>{segment.value}</span>
    }
    const label = `${segment.entry.label} ${segment.raw}`
    if (useDomTitle) {
      const titleText = `${segment.raw} — ${segment.entry.label} (${segment.entry.description})`
      return (
        <span key={index} className="gitmoji-token" title={titleText} aria-label={label}>
          {segment.entry.emoji}
        </span>
      )
    }
    return (
      <Tooltip key={index} item={buildTooltipItem(segment.entry, segment.raw)} className="gitmoji-tooltip-wrap">
        <span className="gitmoji-token" aria-label={label}>
          {segment.entry.emoji}
        </span>
      </Tooltip>
    )
  })

  return className ? <span className={className}>{content}</span> : <>{content}</>
}
