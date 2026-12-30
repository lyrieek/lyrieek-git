export type ContextMenuIconName = 'link' | 'copy' | 'external' | 'folder' | 'eyeOff' | 'trash' | 'switch' | 'cherryPick' | 'undo'

export function MenuIcon({ name }: { name: ContextMenuIconName }) {
  return (
    <svg
      className="context-menu-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'link' ? (
        <>
          <path d="M6.5 9.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5l-1 1" />
          <path d="M9.5 6.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5l1-1" />
        </>
      ) : null}
      {name === 'copy' ? (
        <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
        </>
      ) : null}
      {name === 'external' ? (
        <>
          <path d="M9.5 2.5h4v4" />
          <path d="M7 9l6.5-6.5" />
          <path d="M12.5 9.5v3a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 2.5 12.5v-7A1.5 1.5 0 0 1 4 4h3" />
        </>
      ) : null}
      {name === 'folder' ? (
        <path d="M2.5 4.5A1.5 1.5 0 0 1 4 3h2.4l1.3 1.5H12A1.5 1.5 0 0 1 13.5 6v6A1.5 1.5 0 0 1 12 13.5H4A1.5 1.5 0 0 1 2.5 12V4.5Z" />
      ) : null}
      {name === 'eyeOff' ? (
        <>
          <path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Z" />
          <path d="M3 13L13 3" />
        </>
      ) : null}
      {name === 'trash' ? (
        <>
          <path d="M3 4.5h10" />
          <path d="M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5" />
          <path d="M4.5 4.5l.7 8.5a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.7-8.5" />
        </>
      ) : null}
      {name === 'switch' ? (
        <>
          <circle cx="4.5" cy="4" r="1.5" />
          <circle cx="4.5" cy="12" r="1.5" />
          <circle cx="11.5" cy="6" r="1.5" />
          <path d="M4.5 5.5v5" />
          <path d="M11.5 7.5c0 2.5-2 3-5.5 3" />
        </>
      ) : null}
      {name === 'cherryPick' ? (
        <>
          <circle cx="5" cy="11.5" r="2.2" />
          <circle cx="11" cy="10.5" r="2.2" />
          <path d="M5.6 9.4C6.5 6.4 8 4.4 9.5 2.6" />
          <path d="M10.8 8.3C10.8 6 10.3 4.2 9.5 2.6" />
          <path d="M9.5 2.6c1.5.2 2.8.8 3.6 1.8" />
        </>
      ) : null}
      {name === 'undo' ? (
        <>
          <path d="M4.5 6.5H10a3.5 3.5 0 1 1 0 7H7.5" />
          <path d="M6.5 4 4 6.5 6.5 9" />
        </>
      ) : null}
    </svg>
  )
}
