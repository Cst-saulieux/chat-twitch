export const FONT_OPTIONS = [
  { name: 'Inter', weights: '400;700' },
  { name: 'Roboto', weights: '400;700' },
  { name: 'Poppins', weights: '400;700' },
  { name: 'Montserrat', weights: '400;700' },
  { name: 'Nunito', weights: '400;700' },
  { name: 'Oswald', weights: '400;700' },
  { name: 'Fira Code', weights: '400;700' },
  { name: 'Press Start 2P', weights: null },
  { name: 'Bangers', weights: null },
  { name: 'system-ui', system: true },
]

export const AVATAR_SHAPES = [
  { value: 'round', label: 'Rond' },
  { value: 'rounded', label: 'Arrondi' },
  { value: 'square', label: 'Carré' },
]

export const AVATAR_RADIUS = { round: '50%', rounded: '22%', square: '0' }

export const ANIMATIONS = [
  { value: 'none', label: 'Aucune' },
  { value: 'fade', label: 'Fondu' },
  { value: 'slide-left', label: 'Glissement depuis la gauche' },
  { value: 'slide-up', label: 'Glissement depuis le bas' },
]

export const DEFAULT_THEME = {
  fontFamily: 'Inter',
  textColor: '#ffffff',
  nameColor: '#c4a7ff',
  useTwitchColors: true,
  avatarShape: 'round',
  bgColor: '#000000',
  bgOpacity: 0.6,
  borderWidth: 0,
  borderColor: '#9146ff',
  borderRadius: 12,
  animation: 'slide-left',
}

export const DEFAULT_SETTINGS = {
  channel_login: '',
  fallback_to_twitch_avatar: true,
  avatar_size: 48,
  font_size: 18,
  max_messages: 8,
  message_lifetime_seconds: 30,
  show_badges: true,
  theme: DEFAULT_THEME,
}

/** Construit un objet de réglages complet depuis une ligne SQL (ou null). */
export function normalizeSettings(row) {
  const d = DEFAULT_SETTINGS
  return {
    channel_login: row?.channel_login ?? d.channel_login,
    fallback_to_twitch_avatar: row?.fallback_to_twitch_avatar ?? d.fallback_to_twitch_avatar,
    avatar_size: row?.avatar_size ?? d.avatar_size,
    font_size: row?.font_size ?? d.font_size,
    max_messages: row?.max_messages ?? d.max_messages,
    message_lifetime_seconds: row?.message_lifetime_seconds ?? d.message_lifetime_seconds,
    show_badges: row?.show_badges ?? d.show_badges,
    theme: { ...DEFAULT_THEME, ...(row?.theme ?? {}) },
  }
}

export function hexToRgba(hex, alpha = 1) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')
  const n = match ? parseInt(match[1], 16) : 0
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Charge une police Google Fonts (une seule fois). */
export function loadGoogleFont(name) {
  const font = FONT_OPTIONS.find((f) => f.name === name)
  if (!font || font.system) return
  const id = `gfont-${name.replace(/\s+/g, '-')}`
  if (document.getElementById(id)) return

  const family = name.replace(/\s+/g, '+') + (font.weights ? `:wght@${font.weights}` : '')
  const link = document.createElement('link')
  link.id = id
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${family}&display=swap`
  document.head.appendChild(link)
}