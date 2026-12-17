import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import tmi from 'tmi.js'
import { supabase, getAvatarPublicUrl } from '../lib/supabase.js'
import ChatMessage, { OverlayKeyframes } from '../components/overlay/ChatMessage.jsx'
import { loadGoogleFont, normalizeSettings } from '../lib/overlayTheme.js'

// ---------------------------------------------------------------------
// Réglages techniques (modifiables)
// ---------------------------------------------------------------------
const HIDE_COMMANDS = true // masque les messages qui commencent par "!"
const IGNORED_USERS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot']
const TRACKED_BADGES = ['broadcaster', 'moderator', 'vip', 'subscriber']

const MAX_STORED_MESSAGES = 50
const FADE_OUT_MS = 400
const SETTINGS_REFRESH_MS = 30_000 // relit les réglages (Personnaliser) toutes les 30 s
const AVATARS_RESYNC_MS = 60_000 // resynchronise les avatars validés et titres toutes les 60 s
const TWITCH_AVATAR_TTL_MS = 24 * 60 * 60 * 1000
const TWITCH_AVATAR_RETRY_MS = 10 * 60 * 1000
const TWITCH_AVATAR_CACHE_KEY = 'figurine-overlay:twitch-avatars:v1'

// ---------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------
function omitKey(obj, key) {
  const { [key]: _removed, ...rest } = obj
  return rest
}

function readTwitchAvatarCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(TWITCH_AVATAR_CACHE_KEY) ?? '{}')
    const now = Date.now()
    return Object.fromEntries(
      Object.entries(raw).filter(([, v]) => v?.url && now - v.ts < TWITCH_AVATAR_TTL_MS)
    )
  } catch {
    return {}
  }
}

function writeTwitchAvatarCache(cache) {
  try {
    localStorage.setItem(TWITCH_AVATAR_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // stockage indisponible : le cache mémoire suffit
  }
}

/** Transforme le texte + les emotes Twitch en tableau de nœuds React. */
function renderMessageContent(text, emotes) {
  if (!emotes) return text

  const ranges = []
  for (const [id, positions] of Object.entries(emotes)) {
    for (const position of positions) {
      const [start, end] = position.split('-').map(Number)
      ranges.push({ id, start, end })
    }
  }
  if (ranges.length === 0) return text

  ranges.sort((a, b) => a.start - b.start)
  const chars = Array.from(text) // indices Twitch = caractères Unicode
  const parts = []
  let cursor = 0

  ranges.forEach((r, i) => {
    if (r.start > cursor) parts.push(chars.slice(cursor, r.start).join(''))
    parts.push(
      <img
        key={`${i}-${r.id}`}
        src={`https://static-cdn.jtvnw.net/emoticons/v2/${r.id}/default/dark/2.0`}
        alt={chars.slice(r.start, r.end + 1).join('')}
        style={{ height: '1.5em', verticalAlign: 'middle', margin: '0 1px' }}
      />
    )
    cursor = r.end + 1
  })
  if (cursor < chars.length) parts.push(chars.slice(cursor).join(''))
  return parts
}

// ---------------------------------------------------------------------
// Page overlay
// ---------------------------------------------------------------------
export default function Overlay() {
  const { token } = useParams()
  const [searchParams] = useSearchParams()

  const [settings, setSettings] = useState(() => normalizeSettings(null))
  const [status, setStatus] = useState(token ? 'loading' : 'ready') // loading | ready | error
  const [errorText, setErrorText] = useState('')
  const [messages, setMessages] = useState([])
  const [approved, setApproved] = useState({}) // { login: { id, path } }
  const [titles, setTitles] = useState({}) // { login: { label, color, bg_color } }
  const [twitchAvatars, setTwitchAvatars] = useState(readTwitchAvatarCache) // { login: { url, ts } }

  const settingsRef = useRef(settings)
  const approvedRef = useRef(approved)
  const seenRef = useRef(new Set(Object.keys(twitchAvatars)))
  const queueRef = useRef([])
  const processingRef = useRef(false)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    approvedRef.current = approved
  }, [approved])

  // Chaîne : ?channel= prioritaire, sinon celle des réglages
  const rawChannel = searchParams.get('channel') || settings.channel_login || ''
  const channel = rawChannel.trim().replace(/^[#@]/, '').toLowerCase()
  const activeChannel = /^[a-z0-9_]{1,25}$/.test(channel) ? channel : ''

  // ---------- Fond transparent ----------
  useEffect(() => {
    const nodes = [document.documentElement, document.body, document.getElementById('root')].filter(Boolean)
    const previous = nodes.map((n) => [n.style.background, n.style.margin, n.style.overflow])
    nodes.forEach((n) => {
      n.style.background = 'transparent'
      n.style.margin = '0'
      n.style.overflow = 'hidden'
    })
    return () => {
      nodes.forEach((n, i) => {
        ;[n.style.background, n.style.margin, n.style.overflow] = previous[i]
      })
    }
  }, [])

  // ---------- Réglages (RPC publique par token) ----------
  useEffect(() => {
    if (!token) return undefined
    let cancelled = false

    const load = async () => {
      const { data, error } = await supabase.rpc('get_overlay_settings', { p_token: token })
      if (cancelled) return
      const row = Array.isArray(data) ? data[0] : data

      if (error || !row) {
        setStatus((s) => {
          if (s === 'ready') return s // on garde l'overlay actif en cas de coupure ponctuelle
          setErrorText(error?.message ?? 'URL d’overlay invalide ou expirée.')
          return 'error'
        })
        return
      }

      const next = normalizeSettings(row)
      setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      setStatus('ready')
    }

    load()
    const timer = setInterval(load, SETTINGS_REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [token])

  useEffect(() => {
    loadGoogleFont(settings.theme.fontFamily)
  }, [settings.theme.fontFamily])

  // ---------- Avatars validés : chargement + Realtime ----------
  const syncApproved = useCallback(async () => {
    const next = {}
    const PAGE = 1000
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('avatars')
        .select('id, twitch_login, image_path')
        .eq('status', 'approved')
        .eq('is_active', true)
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) {
        console.warn('[overlay] lecture des avatars impossible :', error.message)
        return
      }
      for (const row of data) next[row.twitch_login] = { id: row.id, path: row.image_path }
      if (data.length < PAGE) break
    }
    setApproved(next)
  }, [])

  useEffect(() => {
    syncApproved()
    const timer = setInterval(syncApproved, AVATARS_RESYNC_MS)

    const realtime = supabase
      .channel('overlay-avatars')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avatars' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = payload.old?.id
          if (!id) return
          setApproved((prev) => {
            const entry = Object.entries(prev).find(([, v]) => v.id === id)
            return entry ? omitKey(prev, entry[0]) : prev
          })
          return
        }

        const row = payload.new
        if (!row) return
        setApproved((prev) => {
          if (row.status === 'approved' && row.is_active) {
            return { ...prev, [row.twitch_login]: { id: row.id, path: row.image_path } }
          }
          return prev[row.twitch_login]?.id === row.id ? omitKey(prev, row.twitch_login) : prev
        })
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') syncApproved() // (re)synchronise à chaque (re)connexion
      })

    return () => {
      clearInterval(timer)
      supabase.removeChannel(realtime)
    }
  }, [syncApproved])

  // ---------- Titres personnalisés : chargement + Realtime ----------
  const syncTitles = useCallback(async () => {
    const { data, error } = await supabase
      .from('viewer_titles')
      .select('twitch_login, title:custom_titles(label, color, bg_color)')
    if (error) {
      console.warn('[overlay] lecture des titres impossible :', error.message)
      return
    }
    const next = {}
    for (const row of data ?? []) {
      const login = row.twitch_login?.toLowerCase()
      if (login && row.title?.label) next[login] = row.title
    }
    setTitles(next)
  }, [])

  useEffect(() => {
    syncTitles()
    const timer = setInterval(syncTitles, AVATARS_RESYNC_MS)

    const realtime = supabase
      .channel('overlay-titles')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viewer_titles' }, () => syncTitles())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'custom_titles' }, () => syncTitles())
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') syncTitles()
      })

    return () => {
      clearInterval(timer)
      supabase.removeChannel(realtime)
    }
  }, [syncTitles])

  // ---------- Avatars Twitch par défaut (file d'attente + cache local) ----------
  useEffect(() => {
    writeTwitchAvatarCache(twitchAvatars)
  }, [twitchAvatars])

  const processQueue = useCallback(async () => {
    if (processingRef.current) return
    processingRef.current = true

    while (queueRef.current.length > 0) {
      const login = queueRef.current.shift()
      try {
        const res = await fetch(`https://decapi.me/twitch/avatar/${encodeURIComponent(login)}`)
        const url = (await res.text()).trim()
        if (!res.ok || !/^https:\/\//.test(url)) throw new Error(`réponse inattendue : ${url}`)
        setTwitchAvatars((prev) => ({ ...prev, [login]: { url, ts: Date.now() } }))
      } catch (err) {
        console.warn(`[overlay] avatar Twitch introuvable pour ${login} :`, err.message)
        setTimeout(() => seenRef.current.delete(login), TWITCH_AVATAR_RETRY_MS)
      }
    }

    processingRef.current = false
  }, [])

  const ensureTwitchAvatar = useCallback(
    (login) => {
      if (seenRef.current.has(login)) return
      seenRef.current.add(login)
      queueRef.current.push(login)
      processQueue()
    },
    [processQueue]
  )

  // ---------- Chat Twitch (tmi.js, lecture anonyme) ----------
  useEffect(() => {
    if (status !== 'ready' || !activeChannel) return undefined

    const client = new tmi.Client({
      options: { skipMembership: true },
      connection: { secure: true, reconnect: true },
      channels: [activeChannel],
    })

    client.on('message', (_channel, tags, text, self) => {
      if (self) return
      const login = (tags.username ?? '').toLowerCase()
      if (!login || IGNORED_USERS.includes(login)) return
      if (HIDE_COMMANDS && text.startsWith('!')) return

      // Pas d'avatar validé ? On prépare l'avatar Twitch en arrière-plan.
      if (!approvedRef.current[login] && settingsRef.current.fallback_to_twitch_avatar) {
        ensureTwitchAvatar(login)
      }

      const message = {
        id: tags.id ?? `${Date.now()}-${Math.random()}`,
        login,
        name: tags['display-name'] ?? login,
        color: tags.color ?? null,
        badges: Object.keys(tags.badges ?? {}).filter((b) => TRACKED_BADGES.includes(b)),
        text: renderMessageContent(text, tags.emotes),
        born: Date.now(),
        leaving: false,
      }
      setMessages((prev) => [...prev, message].slice(-MAX_STORED_MESSAGES))
    })

    client.connect().catch((err) => console.warn('[overlay] connexion au chat impossible :', err))

    return () => {
      client.removeAllListeners()
      client.disconnect().catch(() => {})
    }
  }, [status, activeChannel, ensureTwitchAvatar])

  // ---------- Disparition automatique (avec fondu) ----------
  useEffect(() => {
    const timer = setInterval(() => {
      const life = settingsRef.current.message_lifetime_seconds * 1000
      if (!life) return
      const now = Date.now()

      setMessages((prev) => {
        let changed = false
        const next = []
        for (const m of prev) {
          const age = now - m.born
          if (age >= life) {
            changed = true
            continue
          }
          const leaving = age >= life - FADE_OUT_MS
          if (leaving !== m.leaving) {
            changed = true
            next.push({ ...m, leaving })
          } else {
            next.push(m)
          }
        }
        return changed ? next : prev
      })
    }, 250)
    return () => clearInterval(timer)
  }, [])

  // ---------- Rendu ----------
  function resolveAvatar(login) {
    const entry = approved[login]
    if (entry) return { url: getAvatarPublicUrl(entry.path) }
    if (!settings.fallback_to_twitch_avatar) return null
    const twitch = twitchAvatars[login]
    return twitch ? { url: twitch.url } : { initial: login.charAt(0).toUpperCase(), bg: '#9146ff' }
  }

  const noticeStyle = {
    display: 'inline-block',
    margin: 8,
    padding: '6px 10px',
    borderRadius: 6,
    background: 'rgba(0,0,0,0.7)',
    color: '#fff',
    font: '14px system-ui, sans-serif',
  }

  if (status === 'error') return <p style={noticeStyle}>Overlay : {errorText}</p>
  if (status === 'ready' && !activeChannel) {
    return (
      <p style={noticeStyle}>
        Overlay : aucune chaîne. Ajoute ?channel=ton_pseudo à l’URL ou enregistre une chaîne dans
        Personnaliser.
      </p>
    )
  }

  const visible = messages.slice(-settings.max_messages)

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        alignItems: 'flex-start',
        gap: 8,
        padding: 8,
        boxSizing: 'border-box',
        overflow: 'hidden',
        background: 'transparent',
      }}
    >
      <OverlayKeyframes />
      {visible.map((m) => (
        <div
          key={m.id}
          style={{
            maxWidth: '100%',
            opacity: m.leaving ? 0 : 1,
            transition: `opacity ${FADE_OUT_MS}ms ease`,
          }}
        >
          <ChatMessage
            settings={settings}
            message={{
              id: m.id,
              name: m.name,
              color: m.color,
              badges: m.badges,
              title: titles[m.login] ?? null,
              text: m.text,
              avatar: resolveAvatar(m.login),
            }}
          />
        </div>
      ))}
    </div>
  )
}
