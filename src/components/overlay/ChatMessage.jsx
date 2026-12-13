import { AVATAR_RADIUS, hexToRgba } from '../../lib/overlayTheme.js'

const BADGE_STYLES = {
  broadcaster: { label: 'STREAMER', bg: '#e91916' },
  moderator: { label: 'MOD', bg: '#00ad03' },
  vip: { label: 'VIP', bg: '#e005b9' },
  subscriber: { label: 'SUB', bg: '#9146ff' },
}

export function OverlayKeyframes() {
  return (
    <style>{`
      @keyframes ov-fade { from { opacity: 0 } to { opacity: 1 } }
      @keyframes ov-slide-left { from { opacity: 0; transform: translateX(-32px) } to { opacity: 1; transform: none } }
      @keyframes ov-slide-up { from { opacity: 0; transform: translateY(24px) } to { opacity: 1; transform: none } }
    `}</style>
  )
}

function Avatar({ avatar, size, shape }) {
  if (!avatar) return null
  const common = {
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: AVATAR_RADIUS[shape] ?? '50%',
  }
  if (avatar.url) {
    return <img src={avatar.url} alt="" style={{ ...common, objectFit: 'cover', display: 'block' }} />
  }
  return (
    <div
      style={{
        ...common,
        background: avatar.bg ?? '#9146ff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.55,
        fontWeight: 700,
        color: '#fff',
      }}
    >
      {avatar.emoji ?? avatar.initial ?? '?'}
    </div>
  )
}

/**
 * message  : { id, name, color?, badges?: string[], text, avatar?: { url | emoji | initial, bg } | null }
 * settings : réglages normalisés (voir normalizeSettings)
 */
export default function ChatMessage({ message, settings, animate = true }) {
  const theme = settings.theme
  const nameColor = theme.useTwitchColors && message.color ? message.color : theme.nameColor
  const animation =
    animate && theme.animation !== 'none'
      ? { animation: `ov-${theme.animation} 400ms ease-out both` }
      : {}

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: Math.round(settings.avatar_size * 0.25),
        width: 'fit-content',
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: `${Math.round(settings.font_size * 0.4)}px ${Math.round(settings.font_size * 0.6)}px`,
        background: hexToRgba(theme.bgColor, theme.bgOpacity),
        border: theme.borderWidth > 0 ? `${theme.borderWidth}px solid ${theme.borderColor}` : 'none',
        borderRadius: theme.borderRadius,
        fontFamily: `'${theme.fontFamily}', system-ui, sans-serif`,
        fontSize: settings.font_size,
        lineHeight: 1.3,
        color: theme.textColor,
        ...animation,
      }}
    >
      <Avatar avatar={message.avatar} size={settings.avatar_size} shape={theme.avatarShape} />
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {settings.show_badges &&
            (message.badges ?? []).map((b) =>
              BADGE_STYLES[b] ? (
                <span
                  key={b}
                  style={{
                    background: BADGE_STYLES[b].bg,
                    color: '#fff',
                    fontSize: '0.55em',
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: 4,
                    letterSpacing: 0.4,
                  }}
                >
                  {BADGE_STYLES[b].label}
                </span>
              ) : null
            )}
          <span style={{ color: nameColor, fontWeight: 700 }}>{message.name}</span>
        </div>
        <div style={{ overflowWrap: 'anywhere' }}>{message.text}</div>
      </div>
    </div>
  )
}