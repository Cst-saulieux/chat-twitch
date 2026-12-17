import { useMemo } from 'react'
import { AVATAR_RADIUS, hexToRgba } from '../../lib/overlayTheme.js'

const BADGE_STYLES = {
  broadcaster: { label: 'STREAMER', bg: '#e91916' },
  moderator: { label: 'MOD', bg: '#00ad03' },
  vip: { label: 'VIP', bg: '#e005b9' },
  subscriber: { label: 'SUB', bg: '#9146ff' },
}

// Formes de coup de pinceau (viewBox 200x100, étirées à la taille du message)
const BRUSH_VARIANTS = [
  {
    path: 'M4,22 C10,10 30,14 52,9 S96,13 130,8 S178,12 196,16 L199,30 C193,38 198,46 194,56 C199,66 192,76 196,86 C170,92 150,88 124,93 S70,89 44,94 S14,90 5,84 C9,72 2,64 6,54 C1,44 8,34 4,22 Z',
    splats: [
      { left: '97%', top: '-12%', size: 0.34 },
      { left: '103%', top: '38%', size: 0.2 },
      { left: '28%', top: '104%', size: 0.24 },
    ],
  },
  {
    path: 'M2,30 C8,14 26,8 58,12 S104,6 138,11 S186,6 198,20 C195,32 199,42 195,52 C198,64 194,74 199,84 C176,96 146,90 118,95 S66,90 36,96 S8,88 3,78 C7,66 1,58 5,48 C0,40 5,36 2,30 Z',
    splats: [
      { left: '-3%', top: '-14%', size: 0.26 },
      { left: '99%', top: '78%', size: 0.3 },
      { left: '64%', top: '106%', size: 0.18 },
    ],
  },
  {
    path: 'M6,18 C16,8 38,16 66,10 S112,14 144,7 S184,14 197,24 C192,34 199,44 193,54 C198,64 191,72 197,82 C172,90 152,94 120,89 S72,96 46,91 S12,94 3,86 C9,76 1,66 7,56 C2,46 9,38 3,30 C4,26 5,22 6,18 Z',
    splats: [
      { left: '92%', top: '-16%', size: 0.22 },
      { left: '-4%', top: '86%', size: 0.28 },
      { left: '101%', top: '50%', size: 0.16 },
    ],
  },
]

export function OverlayKeyframes() {
  return (
    <style>{`
      @keyframes ov-fade { from { opacity: 0 } to { opacity: 1 } }
      @keyframes ov-slide-left { from { opacity: 0; transform: translateX(-32px) } to { opacity: 1; transform: none } }
      @keyframes ov-slide-up { from { opacity: 0; transform: translateY(24px) } to { opacity: 1; transform: none } }
      @keyframes ov-brush {
        0% {
          opacity: 0;
          transform: scaleX(0.55) skewX(-8deg);
          clip-path: inset(-30% 100% -30% -60px);
        }
        55% {
          opacity: 1;
          transform: scaleX(1.03) skewX(1.5deg);
          clip-path: inset(-30% 0% -30% -60px);
        }
        100% {
          opacity: 1;
          transform: none;
          clip-path: inset(-30% -30% -30% -60px);
        }
      }
      @keyframes ov-splat {
        0%, 45% { opacity: 0; transform: scale(0) }
        75% { opacity: 1; transform: scale(1.25) }
        100% { opacity: 1; transform: scale(1) }
      }
    `}</style>
  )
}

function Avatar({ avatar, size, shape, ringColor, ringWidth = 0, style }) {
  if (!avatar) return null
  const common = {
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: AVATAR_RADIUS[shape] ?? '50%',
    ...(ringWidth > 0
      ? { boxShadow: `0 0 0 ${ringWidth}px ${ringColor}, 0 2px 8px rgba(0,0,0,0.45)` }
      : {}),
    ...style,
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

function hashString(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
  return Math.abs(h)
}

/**
 * message  : { id, name, color?, badges?: string[], text, avatar?: { url | emoji | initial, bg } | null,
 *              title?: { label, color, bg_color } | null }
 * settings : réglages normalisés (voir normalizeSettings)
 *
 * Style "tache de peinture" : theme.messageStyle === 'paint'
 * Variante (0..2) optionnelle : theme.paintVariant (sinon choisie selon l'id du message)
 */
export default function ChatMessage({ message, settings, animate = true }) {
  const theme = settings.theme
  const nameColor = theme.useTwitchColors && message.color ? message.color : theme.nameColor
  const isPaint = theme.messageStyle === 'paint'
  const bgFill = hexToRgba(theme.bgColor, theme.bgOpacity)

  const variantIndex = useMemo(() => {
    if (Number.isInteger(theme.paintVariant) && theme.paintVariant >= 0) {
      return theme.paintVariant % BRUSH_VARIANTS.length
    }
    return hashString(String(message.id ?? message.name ?? '')) % BRUSH_VARIANTS.length
  }, [theme.paintVariant, message.id, message.name])

  const animationName = isPaint && theme.animation !== 'none' ? 'brush' : theme.animation
  const animation =
    animate && theme.animation !== 'none'
      ? {
          animation: `ov-${animationName} ${isPaint ? 520 : 400}ms ${
            isPaint ? 'cubic-bezier(0.22, 0.9, 0.3, 1)' : 'ease-out'
          } both`,
          ...(isPaint ? { transformOrigin: 'left center' } : {}),
        }
      : {}

  // ---------- Style classique (inchangé) ----------
  if (!isPaint) {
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
          background: bgFill,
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
        <MessageBody message={message} settings={settings} nameColor={nameColor} />
      </div>
    )
  }

  // ---------- Style coup de pinceau ----------
  const variant = BRUSH_VARIANTS[variantIndex]
  const avatarSize = settings.avatar_size
  const avatarOffset = message.avatar ? Math.round(avatarSize * 0.3) : 0
  const padY = Math.round(settings.font_size * 0.75)
  const padX = Math.round(settings.font_size * 1.1)
  const ringColor = theme.borderWidth > 0 ? theme.borderColor : nameColor
  const ringWidth = Math.max(2, Math.round(avatarSize * 0.07))
  const strokeWidth = theme.borderWidth > 0 ? theme.borderWidth : 0

  return (
    <div
      style={{
        position: 'relative',
        width: 'fit-content',
        maxWidth: `calc(100% - ${avatarOffset}px)`,
        marginLeft: avatarOffset,
        boxSizing: 'border-box',
        padding: `${padY}px ${padX}px ${padY}px ${padX}px`,
        fontFamily: `'${theme.fontFamily}', system-ui, sans-serif`,
        fontSize: settings.font_size,
        lineHeight: 1.3,
        color: theme.textColor,
        ...animation,
      }}
    >
      {/* Tache de peinture étirable */}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 100"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflow: 'visible',
          pointerEvents: 'none',
          filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.35))',
        }}
      >
        <path
          d={variant.path}
          fill={bgFill}
          stroke={strokeWidth > 0 ? theme.borderColor : 'none'}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Éclaboussures subtiles */}
      {variant.splats.map((s, i) => {
        const d = Math.max(5, Math.round(settings.font_size * s.size))
        return (
          <span
            key={i}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: s.left,
              top: s.top,
              width: d,
              height: d,
              borderRadius: '50%',
              background: bgFill,
              pointerEvents: 'none',
              ...(animate && theme.animation !== 'none'
                ? { animation: `ov-splat 560ms ease-out ${180 + i * 70}ms both` }
                : {}),
            }}
          />
        )
      })}

      {/* Contenu */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'flex-start',
          gap: Math.round(avatarSize * 0.25),
          paddingLeft: avatarOffset > 0 ? Math.round(avatarSize * 0.1) : 0,
          textShadow: '0 1px 2px rgba(0,0,0,0.45)',
        }}
      >
        <Avatar
          avatar={message.avatar}
          size={avatarSize}
          shape={theme.avatarShape}
          ringColor={ringColor}
          ringWidth={ringWidth}
          style={{ marginLeft: -(avatarOffset + Math.round(padX * 0.6)), position: 'relative', zIndex: 2 }}
        />
        <MessageBody message={message} settings={settings} nameColor={nameColor} />
      </div>
    </div>
  )
}

function MessageTitle({ title }) {
  const label = typeof title?.label === 'string' ? title.label.trim() : ''
  if (!label) return null

  const hasBg = Boolean(title.bg_color)
  const color = title.color || (hasBg ? '#ffffff' : '#e5e7eb')

  return (
    <div style={{ marginTop: 2, marginBottom: 2, lineHeight: 1 }}>
      <span
        style={{
          display: 'inline-block',
          maxWidth: '100%',
          boxSizing: 'border-box',
          fontSize: '0.62em',
          fontWeight: 600,
          lineHeight: 1.25,
          letterSpacing: 0.3,
          color,
          background: hasBg ? title.bg_color : 'transparent',
          padding: hasBg ? '1px 6px' : 0,
          borderRadius: hasBg ? 6 : 0,
          overflowWrap: 'anywhere',
          textShadow: hasBg ? 'none' : '0 1px 2px rgba(0,0,0,0.6)',
        }}
      >
        {label}
      </span>
    </div>
  )
}

function MessageBody({ message, settings, nameColor }) {
  return (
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

      {message.title?.label && (
        <div style={{ marginTop: 2, marginBottom: 2 }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: '0.62em',
              fontWeight: 600,
              lineHeight: 1.2,
              padding: message.title.bg_color ? '1px 6px' : 0,
              borderRadius: message.title.bg_color ? 999 : 0,
              color: message.title.color ?? '#fff',
              background: message.title.bg_color ?? 'transparent',
            }}
          >
            {message.title.label}
          </span>
        </div>
      )}

      <div style={{ overflowWrap: 'anywhere' }}>{message.text}</div>
    </div>
  )
}