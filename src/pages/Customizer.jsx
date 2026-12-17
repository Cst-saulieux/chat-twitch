import { useEffect, useRef, useState } from 'react'

import { Link } from 'react-router-dom'

import { supabase, signInWithTwitch, signOut, getTwitchInfo } from '../lib/supabase.js'

import { useStaffRole } from '../hooks/useStaffRole.js'

import ChatMessage, { OverlayKeyframes } from '../components/overlay/ChatMessage.jsx'

import {

  ANIMATIONS,

  AVATAR_SHAPES,

  FONT_OPTIONS,

  loadGoogleFont,

  normalizeSettings,

} from '../lib/overlayTheme.js'

 

// ---------------------------------------------------------------------

// Données de l'aperçu

// ---------------------------------------------------------------------

const PREVIEW_BACKGROUNDS = {

  dark: { label: 'Sombre', style: { background: '#0f0f12' } },

  light: { label: 'Clair', style: { background: '#e5e7eb' } },

  checker: {

    label: 'Damier',

    style: {

      backgroundColor: '#374151',

      backgroundImage:

        'linear-gradient(45deg,#4b5563 25%,transparent 25%,transparent 75%,#4b5563 75%),' +

        'linear-gradient(45deg,#4b5563 25%,transparent 25%,transparent 75%,#4b5563 75%)',

      backgroundSize: '24px 24px',

      backgroundPosition: '0 0, 12px 12px',

    },

  },

  game: {

    label: 'Jeu',

    style: { background: 'linear-gradient(135deg,#1e3a8a,#7c3aed 55%,#be185d)' },

  },

}

 

const FAKE_USERS = [

  { name: 'LaFigurine', color: '#FF6B6B', badges: ['subscriber'], figurine: { emoji: '🧙', bg: '#6d28d9' } },

  { name: 'DragonRose', color: '#4ADE80', badges: ['moderator'], figurine: { emoji: '🐉', bg: '#047857' } },

  { name: 'PixelPaladin', color: '#60A5FA', badges: ['vip'], figurine: { emoji: '🛡️', bg: '#1d4ed8' } },

  { name: 'Moussaillon', color: '#FBBF24', badges: [], figurine: null },

  { name: 'GobelinGris', color: '#C084FC', badges: ['subscriber'], figurine: { emoji: '👺', bg: '#4b5563' } },

]

 

const FAKE_TEXTS = [

  'Trop belle cette figurine ! 😍',

  'La peinture est incroyable',

  'Le socle est dingue',

  'On voit tous les détails du visage !',

  'Premier ! 🎉',

  'Tu l’as peinte en combien de temps ?',

  'Un très long message pour tester le retour à la ligne automatique de l’overlay OBS avec beaucoup de texte à afficher',

  'GG à toute l’équipe',

]

 

function buildAvatar(user, settings) {

  if (user.figurine) return user.figurine

  if (settings.fallback_to_twitch_avatar) {

    return { initial: user.name.charAt(0).toUpperCase(), bg: '#9146FF' }

  }

  return null

}

 

// ---------------------------------------------------------------------

// Faux chat : messages qui arrivent et disparaissent en direct

// ---------------------------------------------------------------------

function FakeChat({ settings, backgroundKey, replayKey }) {

  const [messages, setMessages] = useState([])

  const cfgRef = useRef(settings)

 

  useEffect(() => {

    cfgRef.current = settings

  }, [settings])

 

  useEffect(() => {

    setMessages([])

    let counter = 0

 

    const add = () => {

      const i = counter++

      const msg = {

        id: `${replayKey}-${i}`,

        user: FAKE_USERS[i % FAKE_USERS.length],

        text: FAKE_TEXTS[(i * 3 + 1) % FAKE_TEXTS.length],

        born: Date.now(),

      }

      setMessages((prev) => [...prev, msg].slice(-50))

    }

 

    const clean = () => {

      const life = cfgRef.current.message_lifetime_seconds

      if (!life) return

      const now = Date.now()

      setMessages((prev) => {

        const next = prev.filter((m) => now - m.born < life * 1000)

        return next.length === prev.length ? prev : next

      })

    }

 

    add()

    const addTimer = setInterval(add, 2200)

    const cleanTimer = setInterval(clean, 500)

    return () => {

      clearInterval(addTimer)

      clearInterval(cleanTimer)

    }

  }, [replayKey])

 

  const visible = messages.slice(-settings.max_messages)

 

  return (

    <div

      className="relative overflow-hidden rounded-xl border border-neutral-800"

      style={{ height: 520, ...PREVIEW_BACKGROUNDS[backgroundKey].style }}

    >

      <OverlayKeyframes />

      <div

        className="absolute inset-x-0 bottom-0 flex flex-col items-start gap-2 p-4"

        style={{ maxWidth: 520 }}

      >

        {visible.map((m) => (

          <ChatMessage

            key={m.id}

            settings={settings}

            message={{

              id: m.id,

              name: m.user.name,

              color: m.user.color,

              badges: m.user.badges,

              text: m.text,

              avatar: buildAvatar(m.user, settings),

            }}

          />

        ))}

      </div>

    </div>

  )

}

 

// ---------------------------------------------------------------------

// Champs de formulaire

// ---------------------------------------------------------------------

function Section({ title, children }) {

  return (

    <section className="rounded-2xl bg-neutral-900 p-5">

      <h2 className="mb-4 font-semibold">{title}</h2>

      <div className="flex flex-col gap-4">{children}</div>

    </section>

  )

}

 

function RangeField({ label, value, min, max, step = 1, onChange, format }) {

  return (

    <label className="flex flex-col gap-1.5 text-sm">

      <span className="flex justify-between text-neutral-300">

        {label}

        <span className="text-neutral-500">{format ? format(value) : value}</span>

      </span>

      <input

        type="range"

        min={min}

        max={max}

        step={step}

        value={value}

        onChange={(e) => onChange(Number(e.target.value))}

        className="w-full accent-[#9146FF]"

      />

    </label>

  )

}

 

function ColorField({ label, value, onChange }) {

  return (

    <label className="flex items-center justify-between gap-3 text-sm text-neutral-300">

      {label}

      <span className="flex items-center gap-2">

        <span className="font-mono text-xs text-neutral-500">{value}</span>

        <input

          type="color"

          value={value}

          onChange={(e) => onChange(e.target.value)}

          className="h-8 w-12 cursor-pointer rounded bg-transparent"

        />

      </span>

    </label>

  )

}

 

function Toggle({ label, checked, onChange }) {

  return (

    <label className="flex cursor-pointer items-center gap-3 text-sm text-neutral-300">

      <input

        type="checkbox"

        checked={checked}

        onChange={(e) => onChange(e.target.checked)}

        className="h-4 w-4 accent-[#9146FF]"

      />

      {label}

    </label>

  )

}

 

const selectClass = 'w-full rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white'

 

// ---------------------------------------------------------------------

// Page de personnalisation

// ---------------------------------------------------------------------

export default function Customizer() {

  const { loading, user, role } = useStaffRole()

  const isStreamer = role === 'streamer'

  const userId = user?.id ?? null

 

  const [form, setForm] = useState(() => normalizeSettings(null))

  const [saved, setSaved] = useState(null)

  const [token, setToken] = useState(null)

  const [loaded, setLoaded] = useState(false)

  const [saving, setSaving] = useState(false)

  const [message, setMessage] = useState(null)

  const [copied, setCopied] = useState(false)

  const [previewBg, setPreviewBg] = useState('dark')

  const [replayKey, setReplayKey] = useState(0)

  const urlInputRef = useRef(null)

 

  const theme = form.theme

  const setField = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  const setThemeField = (key, value) =>

    setForm((f) => ({ ...f, theme: { ...f.theme, [key]: value } }))

 

  // Chargement des réglages existants

  useEffect(() => {

    if (!userId || !isStreamer) return undefined

    let cancelled = false

 

    ;(async () => {

      const { data, error } = await supabase

        .from('overlay_settings')

        .select('*')

        .eq('owner_id', userId)

        .maybeSingle()

      if (cancelled) return

 

      if (error) {

        setMessage({ type: 'error', text: error.message })

      } else if (data) {

        const settings = normalizeSettings(data)

        setForm(settings)

        setSaved(settings)

        setToken(data.overlay_token)

      } else {

        setForm((f) => ({ ...f, channel_login: getTwitchInfo(user).login ?? '' }))

      }

      setLoaded(true)

    })()

 

    return () => {

      cancelled = true

    }

    // eslint-disable-next-line react-hooks/exhaustive-deps

  }, [userId, isStreamer])

 

  // Charge la police choisie pour l'aperçu

  useEffect(() => {

    loadGoogleFont(form.theme.fontFamily)

  }, [form.theme.fontFamily])

 

  const dirty = saved === null || JSON.stringify(form) !== JSON.stringify(saved)

  const overlayUrl = token ? `${window.location.origin}/overlay/${token}` : ''

 

  async function handleSave() {

    const channel = form.channel_login.trim().replace(/^@/, '').toLowerCase()

    if (!/^[a-z0-9_]{1,25}$/.test(channel)) {

      setMessage({ type: 'error', text: 'Nom de chaîne Twitch invalide.' })

      return

    }

 

    setSaving(true)

    setMessage(null)

    const { data, error } = await supabase

      .from('overlay_settings')

      .upsert(

        {

          owner_id: userId,

          channel_login: channel,

          fallback_to_twitch_avatar: form.fallback_to_twitch_avatar,

          avatar_size: form.avatar_size,

          font_size: form.font_size,

          max_messages: form.max_messages,

          message_lifetime_seconds: form.message_lifetime_seconds,

          show_badges: form.show_badges,

          theme: form.theme,

        },

        { onConflict: 'owner_id' }

      )

      .select()

      .single()

    setSaving(false)

 

    if (error) {

      setMessage({ type: 'error', text: error.message })

      return

    }

 

    const next = normalizeSettings(data)

    setForm(next)

    setSaved(next)

    setToken(data.overlay_token)

    setMessage({ type: 'success', text: 'Réglages enregistrés. L’overlay OBS les utilisera au prochain chargement.' })

  }

 

  function handleReset() {

    if (!window.confirm('Remettre tous les réglages d’apparence par défaut ?')) return

    setForm((f) => ({ ...normalizeSettings(null), channel_login: f.channel_login }))

  }

 

  async function handleCopy() {

    try {

      await navigator.clipboard.writeText(overlayUrl)

      setCopied(true)

      setTimeout(() => setCopied(false), 2000)

    } catch {

      urlInputRef.current?.select()

      setMessage({

        type: 'error',

        text: 'Copie automatique impossible : l’URL est sélectionnée, fais Ctrl + C.',

      })

    }

  }

 

  async function handleRegenerate() {

    const ok = window.confirm(

      'Générer une nouvelle URL ? L’ancienne cessera de fonctionner et il faudra mettre à jour la source dans OBS.'

    )

    if (!ok) return

    const { data, error } = await supabase.rpc('regenerate_overlay_token')

    if (error || !data) {

      setMessage({

        type: 'error',

        text: error?.message ?? 'Enregistre d’abord tes réglages avant de régénérer l’URL.',

      })

      return

    }

    setToken(data)

    setMessage({ type: 'success', text: 'Nouvelle URL générée : pense à la mettre à jour dans OBS.' })

  }

 

  // ---------------- Rendu ----------------

  const shell = (children) => (

    <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-white">

      <div className="max-w-md text-center">{children}</div>

    </main>

  )

 

  if (loading) return shell('Chargement…')

 

  if (!user) {

    return shell(

      <>

        <h1 className="text-2xl font-bold">Personnalisation de l’overlay</h1>

        <p className="mt-3 text-neutral-400">Connecte-toi avec Twitch pour continuer.</p>

        <button

          type="button"

          onClick={signInWithTwitch}

          className="mt-6 rounded-xl bg-[#9146FF] px-6 py-3 font-semibold text-white transition hover:bg-[#7d37e6]"

        >

          Se connecter avec Twitch

        </button>

      </>

    )

  }

 

  if (!isStreamer) {

    return shell(

      <>

        <h1 className="text-2xl font-bold">Accès réservé au streamer</h1>

        <p className="mt-3 text-neutral-400">

          Seul le compte streamer peut modifier l’apparence de l’overlay.

        </p>

        <Link to="/" className="mt-6 inline-block text-[#c4a7ff] underline">

          Retour à l’accueil

        </Link>

      </>

    )

  }

 

  if (!loaded) return shell('Chargement des réglages…')

 

  return (

    <main className="min-h-screen bg-neutral-950 p-6 text-white">

      <div className="mx-auto flex max-w-6xl flex-col gap-6">

        <header className="flex flex-wrap items-center justify-between gap-3">

          <h1 className="text-xl font-bold">Personnaliser l’overlay</h1>

          <nav className="flex items-center gap-2 text-sm">

            <Link

              to="/"

              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"

            >

              Accueil

            </Link>

            <Link

              to="/admin"

              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"

            >

              Modération

            </Link>

            <button

              type="button"

              onClick={signOut}

              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"

            >

              Se déconnecter

            </button>

          </nav>

        </header>

 

        {message && (

          <p

            role="alert"

            className={`rounded-lg px-4 py-3 text-sm ${

              message.type === 'error'

                ? 'bg-red-500/10 text-red-200'

                : 'bg-emerald-500/10 text-emerald-200'

            }`}

          >

            {message.text}

          </p>

        )}

 

        <div className="grid gap-6 lg:grid-cols-2">

          {/* ----------- Colonne réglages ----------- */}

          <div className="flex flex-col gap-5">

            <Section title="Chaîne et badges">

              <label className="flex flex-col gap-1.5 text-sm text-neutral-300">

                Chaîne Twitch dont le chat est lu

                <input

                  type="text"

                  value={form.channel_login}

                  onChange={(e) => setField('channel_login', e.target.value)}

                  placeholder="ton_pseudo_twitch"

                  className={selectClass}

                />

              </label>

              <Toggle

                label="Afficher les badges (STREAMER, MOD, VIP, SUB)"

                checked={form.show_badges}

                onChange={(v) => setField('show_badges', v)}

              />

            </Section>

 

            <Section title="Texte">

              <label className="flex flex-col gap-1.5 text-sm text-neutral-300">

                Police

                <select

                  value={theme.fontFamily}

                  onChange={(e) => setThemeField('fontFamily', e.target.value)}

                  className={selectClass}

                >

                  {FONT_OPTIONS.map((f) => (

                    <option key={f.name} value={f.name}>

                      {f.name === 'system-ui' ? 'Police système' : f.name}

                    </option>

                  ))}

                </select>

              </label>

              <RangeField

                label="Taille du texte"

                value={form.font_size}

                min={12}

                max={48}

                onChange={(v) => setField('font_size', v)}

                format={(v) => `${v} px`}

              />

              <ColorField

                label="Couleur du texte"

                value={theme.textColor}

                onChange={(v) => setThemeField('textColor', v)}

              />

              <Toggle

                label="Utiliser la couleur Twitch de chaque pseudo"

                checked={theme.useTwitchColors}

                onChange={(v) => setThemeField('useTwitchColors', v)}

              />

              <ColorField

                label="Couleur des pseudos (par défaut)"

                value={theme.nameColor}

                onChange={(v) => setThemeField('nameColor', v)}

              />

            </Section>

 

            <Section title="Avatar">

              <RangeField

                label="Taille de l’avatar"

                value={form.avatar_size}

                min={24}

                max={128}

                onChange={(v) => setField('avatar_size', v)}

                format={(v) => `${v} px`}

              />

              <div className="flex flex-col gap-1.5 text-sm text-neutral-300">

                Forme

                <div className="flex gap-2">

                  {AVATAR_SHAPES.map((s) => (

                    <button

                      key={s.value}

                      type="button"

                      onClick={() => setThemeField('avatarShape', s.value)}

                      className={`rounded-lg px-4 py-1.5 text-sm transition ${

                        theme.avatarShape === s.value

                          ? 'bg-[#9146FF] text-white'

                          : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'

                      }`}

                    >

                      {s.label}

                    </button>

                  ))}

                </div>

              </div>

              <Toggle

                label="Afficher l’avatar Twitch quand il n’y a pas de figurine validée"

                checked={form.fallback_to_twitch_avatar}

                onChange={(v) => setField('fallback_to_twitch_avatar', v)}

              />

            </Section>

 

            <Section title="Boîte des messages">

              <div className="flex flex-col gap-1.5 text-sm text-neutral-300">

                Style des messages

                <div className="flex gap-2">

                  {[

                    { value: 'classic', label: 'Classique' },

                    { value: 'paint', label: 'Tache de peinture' },

                  ].map((s) => (

                    <button

                      key={s.value}

                      type="button"

                      onClick={() => setThemeField('messageStyle', s.value)}

                      className={`rounded-lg px-4 py-1.5 text-sm transition ${

                        (theme.messageStyle ?? 'classic') === s.value

                          ? 'bg-[#9146FF] text-white'

                          : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'

                      }`}

                    >

                      {s.label}

                    </button>

                  ))}

                </div>

              </div>

 

              {theme.messageStyle === 'paint' && (

                <div className="flex flex-col gap-1.5 text-sm text-neutral-300">

                  Forme de la tache

                  <div className="flex flex-wrap gap-2">

                    {[

                      { value: null, label: 'Aléatoire' },

                      { value: 0, label: 'Pinceau 1' },

                      { value: 1, label: 'Pinceau 2' },

                      { value: 2, label: 'Pinceau 3' },

                    ].map((v) => (

                      <button

                        key={String(v.value)}

                        type="button"

                        onClick={() => setThemeField('paintVariant', v.value)}

                        className={`rounded-lg px-3 py-1.5 text-sm transition ${

                          (theme.paintVariant ?? null) === v.value

                            ? 'bg-[#9146FF] text-white'

                            : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'

                        }`}

                      >

                        {v.label}

                      </button>

                    ))}

                  </div>

                </div>

              )}

 

              <ColorField

                label="Couleur du fond"

                value={theme.bgColor}

                onChange={(v) => setThemeField('bgColor', v)}

              />

              <RangeField

                label="Opacité du fond"

                value={Math.round(theme.bgOpacity * 100)}

                min={0}

                max={100}

                onChange={(v) => setThemeField('bgOpacity', v / 100)}

                format={(v) => `${v} %`}

              />

              <RangeField

                label="Épaisseur de la bordure"

                value={theme.borderWidth}

                min={0}

                max={8}

                onChange={(v) => setThemeField('borderWidth', v)}

                format={(v) => (v === 0 ? 'Aucune' : `${v} px`)}

              />

              <ColorField

                label="Couleur de la bordure"

                value={theme.borderColor}

                onChange={(v) => setThemeField('borderColor', v)}

              />

              <RangeField

                label="Arrondi des coins"

                value={theme.borderRadius}

                min={0}

                max={40}

                onChange={(v) => setThemeField('borderRadius', v)}

                format={(v) => `${v} px`}

              />

            </Section>

 

            <Section title="Animation et durée">

              <label className="flex flex-col gap-1.5 text-sm text-neutral-300">

                Animation d’entrée

                <select

                  value={theme.animation}

                  onChange={(e) => setThemeField('animation', e.target.value)}

                  className={selectClass}

                >

                  {ANIMATIONS.map((a) => (

                    <option key={a.value} value={a.value}>

                      {a.label}

                    </option>

                  ))}

                </select>

              </label>

              <RangeField

                label="Nombre de messages affichés"

                value={form.max_messages}

                min={1}

                max={20}

                onChange={(v) => setField('max_messages', v)}

              />

              <RangeField

                label="Délai avant disparition d’un message"

                value={form.message_lifetime_seconds}

                min={0}

                max={120}

                onChange={(v) => setField('message_lifetime_seconds', v)}

                format={(v) => (v === 0 ? 'Jamais' : `${v} s`)}

              />

            </Section>

          </div>

 

          {/* ----------- Colonne aperçu / sauvegarde / URL ----------- */}

          <div className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">

            <section className="rounded-2xl bg-neutral-900 p-5">

              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">

                <h2 className="font-semibold">Aperçu en direct</h2>

                <div className="flex flex-wrap items-center gap-2">

                  {Object.entries(PREVIEW_BACKGROUNDS).map(([key, bg]) => (

                    <button

                      key={key}

                      type="button"

                      onClick={() => setPreviewBg(key)}

                      className={`rounded-md px-2.5 py-1 text-xs transition ${

                        previewBg === key

                          ? 'bg-[#9146FF] text-white'

                          : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'

                      }`}

                    >

                      {bg.label}

                    </button>

                  ))}

                  <button

                    type="button"

                    onClick={() => setReplayKey((k) => k + 1)}

                    className="rounded-md bg-neutral-800 px-2.5 py-1 text-xs text-neutral-300 transition hover:bg-neutral-700"

                  >

                    Relancer

                  </button>

                </div>

              </div>

              <FakeChat settings={form} backgroundKey={previewBg} replayKey={replayKey} />

            </section>

 

            <section className="rounded-2xl bg-neutral-900 p-5">

              <div className="flex flex-wrap items-center gap-3">

                <button

                  type="button"

                  onClick={handleSave}

                  disabled={saving || !dirty}

                  className="rounded-lg bg-[#9146FF] px-5 py-2 text-sm font-medium text-white transition hover:bg-[#7d37e6] disabled:opacity-50"

                >

                  {saving ? 'Enregistrement…' : 'Enregistrer'}

                </button>

                <button

                  type="button"

                  onClick={handleReset}

                  className="rounded-lg bg-neutral-800 px-4 py-2 text-sm text-neutral-300 transition hover:bg-neutral-700"

                >

                  Réinitialiser

                </button>

                <span className="text-xs text-neutral-500">

                  {saved === null

                    ? 'Pas encore enregistré'

                    : dirty

                      ? 'Modifications non enregistrées'

                      : 'Tout est enregistré'}

                </span>

              </div>

            </section>

 

            <section className="rounded-2xl bg-neutral-900 p-5">

              <h2 className="mb-3 font-semibold">URL pour OBS</h2>

              {token ? (

                <div className="flex flex-col gap-3">

                  <div className="flex flex-col gap-2 sm:flex-row">

                    <input

                      ref={urlInputRef}

                      readOnly

                      value={overlayUrl}

                      onFocus={(e) => e.target.select()}

                      className="min-w-0 flex-1 rounded-lg bg-neutral-800 px-3 py-2 font-mono text-xs text-neutral-300"

                    />

                    <button

                      type="button"

                      onClick={handleCopy}

                      className="rounded-lg bg-[#9146FF] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#7d37e6]"

                    >

                      {copied ? 'Copié !' : 'Copier l’URL pour OBS'}

                    </button>

                  </div>

                  <p className="text-xs text-neutral-500">

                    Dans OBS : Sources → + → Navigateur, colle l’URL, largeur 600, hauteur 900.

                    L’overlay utilise les réglages enregistrés. Ne partage pas cette URL.

                  </p>

                  <button

                    type="button"

                    onClick={handleRegenerate}

                    className="self-start text-xs text-red-300 underline hover:text-red-200"

                  >

                    Générer une nouvelle URL

                  </button>

                </div>

              ) : (

                <p className="text-sm text-neutral-400">

                  Enregistre tes réglages une première fois pour générer l’URL de l’overlay.

                </p>

              )}

            </section>

          </div>

        </div>

      </div>

    </main>

  )

}