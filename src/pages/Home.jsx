import { useCallback, useEffect, useRef, useState } from 'react'
import {
  supabase,
  signInWithTwitch,
  signOut,
  getTwitchInfo,
  getAvatarPublicUrl,
  fetchAvatarStatus,
  uploadAvatar,
  deleteMyAvatars,
  validateImageFile,
  ALLOWED_MIME_TYPES,
  AVATAR_STATUS,
} from '../lib/supabase.js'

// ---------------------------------------------------------------------
// Paramètres du recadrage
// ---------------------------------------------------------------------
const FRAME = 280 // taille du cadre d'aperçu (px)
const OUTPUT_SIZE = 512 // taille de l'image exportée (px)
const MAX_ZOOM = 4

function clampOffset(offset, width, height) {
  return {
    x: Math.min(0, Math.max(FRAME - width, offset.x)),
    y: Math.min(0, Math.max(FRAME - height, offset.y)),
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Recadre la zone (sx, sy, size) de l'image et la réduit par paliers successifs. */
function cropAndResize(img, sx, sy, size, target) {
  let source = img
  let srcX = sx
  let srcY = sy
  let srcSize = size

  while (srcSize / 2 > target) {
    const nextSize = Math.max(target, Math.round(srcSize / 2))
    const step = document.createElement('canvas')
    step.width = nextSize
    step.height = nextSize
    const stepCtx = step.getContext('2d')
    stepCtx.imageSmoothingEnabled = true
    stepCtx.imageSmoothingQuality = 'high'
    stepCtx.drawImage(source, srcX, srcY, srcSize, srcSize, 0, 0, nextSize, nextSize)
    source = step
    srcX = 0
    srcY = 0
    srcSize = nextSize
  }

  const out = document.createElement('canvas')
  out.width = target
  out.height = target
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, srcX, srcY, srcSize, srcSize, 0, 0, target, target)
  return out
}

/** Renforcement de netteté léger (amount = 0 pour désactiver). */
function sharpen(canvas, amount = 0.25) {
  if (!amount) return
  const ctx = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  const src = ctx.getImageData(0, 0, w, h)
  const dst = ctx.createImageData(w, h)
  const s = src.data
  const d = dst.data

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      for (let c = 0; c < 3; c++) {
        const up = s[(Math.max(y - 1, 0) * w + x) * 4 + c]
        const down = s[(Math.min(y + 1, h - 1) * w + x) * 4 + c]
        const left = s[(y * w + Math.max(x - 1, 0)) * 4 + c]
        const right = s[(y * w + Math.min(x + 1, w - 1)) * 4 + c]
        const value = s[i + c] * (1 + 4 * amount) - amount * (up + down + left + right)
        d[i + c] = value < 0 ? 0 : value > 255 ? 255 : value
      }
      d[i + 3] = s[i + 3]
    }
  }
  ctx.putImageData(dst, 0, 0)
}

// ---------------------------------------------------------------------
// Composant de recadrage (glisser pour déplacer, curseur pour zoomer)
// ---------------------------------------------------------------------
function AvatarCropper({ file, busy, onCancel, onConfirm }) {
  const [src, setSrc] = useState(null)
  const [natural, setNatural] = useState(null) // { w, h }
  const [shape, setShape] = useState('round') // 'round' | 'square'
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const imgRef = useRef(null)
  const dragRef = useRef(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    setNatural(null)
    setZoom(1)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const baseScale = natural ? FRAME / Math.min(natural.w, natural.h) : 1
  const scale = baseScale * zoom
  const displayW = natural ? natural.w * scale : 0
  const displayH = natural ? natural.h * scale : 0

  function handleImageLoad(e) {
    const w = e.currentTarget.naturalWidth
    const h = e.currentTarget.naturalHeight
    const initialScale = FRAME / Math.min(w, h)
    setNatural({ w, h })
    setOffset({ x: (FRAME - w * initialScale) / 2, y: (FRAME - h * initialScale) / 2 })
  }

  function handleZoom(newZoom) {
    if (!natural) return
    const newScale = baseScale * newZoom
    // On garde le point central du cadre fixe pendant le zoom
    const centerX = (FRAME / 2 - offset.x) / scale
    const centerY = (FRAME / 2 - offset.y) / scale
    setZoom(newZoom)
    setOffset(
      clampOffset(
        { x: FRAME / 2 - centerX * newScale, y: FRAME / 2 - centerY * newScale },
        natural.w * newScale,
        natural.h * newScale
      )
    )
  }

  function handlePointerDown(e) {
    if (!natural) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y }
  }

  function handlePointerMove(e) {
    const drag = dragRef.current
    if (!drag || !natural) return
    setOffset(
      clampOffset(
        { x: drag.ox + (e.clientX - drag.px), y: drag.oy + (e.clientY - drag.py) },
        displayW,
        displayH
      )
    )
  }

  function handlePointerUp() {
    dragRef.current = null
  }

    async function handleConfirm() {
    const img = imgRef.current
    if (!img || !natural) return

    // Zone de l'image d'origine visible dans le cadre
    const sx = -offset.x / scale
    const sy = -offset.y / scale
    const size = FRAME / scale

    const canvas = cropAndResize(img, sx, sy, size, OUTPUT_SIZE)
    sharpen(canvas, 0.25)

    let blob = await canvasToBlob(canvas, 'image/webp', 0.95)
    if (!blob || !ALLOWED_MIME_TYPES.includes(blob.type)) {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.95)
    }
    if (blob) onConfirm(blob)
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        className="relative cursor-grab touch-none select-none overflow-hidden bg-neutral-900 active:cursor-grabbing"
        style={{ width: FRAME, height: FRAME }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {src && (
          <img
            ref={imgRef}
            src={src}
            alt="Aperçu à recadrer"
            draggable={false}
            onLoad={handleImageLoad}
            className="pointer-events-none absolute left-0 top-0 max-w-none"
            style={
              natural
                ? {
                    width: displayW,
                    height: displayH,
                    transform: `translate(${offset.x}px, ${offset.y}px)`,
                  }
                : { opacity: 0 }
            }
          />
        )}
        {/* Masque : trou rond ou simple cadre carré */}
        <div
          className={
            shape === 'round'
              ? 'pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/70 shadow-[0_0_0_999px_rgba(0,0,0,0.6)]'
              : 'pointer-events-none absolute inset-0 ring-2 ring-white/70'
          }
        />
      </div>

      <div className="flex gap-2">
        {[
          ['round', 'Rond'],
          ['square', 'Carré'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setShape(value)}
            className={`rounded-lg px-3 py-1.5 text-sm transition ${
              shape === value
                ? 'bg-[#9146FF] text-white'
                : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="flex w-full max-w-xs items-center gap-3 text-sm text-neutral-400">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => handleZoom(Number(e.target.value))}
          className="w-full accent-[#9146FF]"
        />
      </label>

      <p className="text-center text-xs text-neutral-500">
        Fais glisser l’image pour la placer. L’image envoyée est toujours carrée ; la forme
        ronde est appliquée à l’affichage.
      </p>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg bg-neutral-800 px-4 py-2 text-sm text-neutral-200 transition hover:bg-neutral-700 disabled:opacity-50"
        >
          Annuler
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy || !natural}
          className="rounded-lg bg-[#9146FF] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#7d37e6] disabled:opacity-50"
        >
          {busy ? 'Envoi…' : 'Envoyer pour validation'}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Affichage du statut de la dernière demande
// ---------------------------------------------------------------------
const STATUS_UI = {
  [AVATAR_STATUS.PENDING]: {
    label: 'En attente de validation',
    hint: 'Un modérateur va examiner ton image.',
    classes: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  },
  [AVATAR_STATUS.APPROVED]: {
    label: 'Validé',
    hint: 'Ton avatar est affiché dans le chat.',
    classes: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  },
  [AVATAR_STATUS.REJECTED]: {
    label: 'Refusé',
    hint: null,
    classes: 'border-red-500/40 bg-red-500/10 text-red-200',
  },
}

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

function StatusCard({ latest }) {
  const ui = STATUS_UI[latest.status]
  if (!ui) return null

  return (
    <div className={`flex items-start gap-4 rounded-xl border p-4 ${ui.classes}`}>
      <img
        src={getAvatarPublicUrl(latest.image_path)}
        alt="Dernière image envoyée"
        className="h-16 w-16 shrink-0 rounded-lg object-cover"
      />
      <div className="min-w-0">
        <p className="font-semibold">{ui.label}</p>
        {latest.status === AVATAR_STATUS.REJECTED ? (
          <p className="mt-1 text-sm">
            Raison : {latest.rejection_reason?.trim() || 'aucune raison indiquée.'}
          </p>
        ) : (
          <p className="mt-1 text-sm opacity-90">{ui.hint}</p>
        )}
        <p className="mt-1 text-xs opacity-70">Envoyé le {formatDate(latest.created_at)}</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Page d'accueil
// ---------------------------------------------------------------------
export default function Home() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [status, setStatus] = useState(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null) // { type: 'success' | 'error', text }

  const user = session?.user ?? null
  const userId = user?.id ?? null

  // Session Supabase
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthLoading(false)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession))
    return () => subscription.unsubscribe()
  }, [])

  const refresh = useCallback(async () => {
    if (!userId) return
    try {
      setStatus(await fetchAvatarStatus(userId))
    } catch (err) {
      setMessage({ type: 'error', text: err.message ?? 'Impossible de charger tes avatars.' })
    }
  }, [userId])

  // Chargement + mise à jour en temps réel quand un modo valide / refuse
  useEffect(() => {
    if (!userId) {
      setStatus(null)
      return undefined
    }
    refresh()
    const channel = supabase
      .channel(`my-avatars-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'avatars', filter: `user_id=eq.${userId}` },
        () => refresh()
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, refresh])

  function handleFileSelected(e) {
    const selected = e.target.files?.[0]
    e.target.value = '' // permet de re-sélectionner le même fichier
    if (!selected) return

    const error = validateImageFile(selected)
    if (error) {
      setMessage({ type: 'error', text: error })
      return
    }
    setMessage(null)
    setFile(selected)
  }

  async function handleUpload(blob) {
    setBusy(true)
    setMessage(null)
    try {
      await uploadAvatar(userId, blob)
      setFile(null)
      await refresh()
      setMessage({
        type: 'success',
        text: 'Image envoyée ! Un modérateur va la vérifier avant affichage.',
      })
    } catch (err) {
      setMessage({ type: 'error', text: err.message ?? 'Échec de l’envoi.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    const ok = window.confirm(
      'Supprimer ton avatar personnalisé (et tes demandes) ? Ton avatar Twitch sera utilisé à la place.'
    )
    if (!ok) return
    setBusy(true)
    setMessage(null)
    try {
      await deleteMyAvatars(userId)
      await refresh()
      setMessage({ type: 'success', text: 'Avatar supprimé : tu utilises ton avatar Twitch.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.message ?? 'Échec de la suppression.' })
    } finally {
      setBusy(false)
    }
  }

  // ---------------- Rendu ----------------
  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 text-neutral-400">
        Chargement…
      </main>
    )
  }

  // Non connecté
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-white">
        <div className="max-w-md text-center">
          <h1 className="text-3xl font-bold">Ton avatar de figurine dans le chat</h1>
          <p className="mt-3 text-neutral-400">
            Connecte-toi avec Twitch, envoie la photo de ta figurine et, une fois validée par
            l’équipe de modération, elle apparaîtra à côté de tes messages.
          </p>
          <button
            type="button"
            onClick={signInWithTwitch}
            className="mt-8 rounded-xl bg-[#9146FF] px-6 py-3 font-semibold text-white transition hover:bg-[#7d37e6]"
          >
            Se connecter avec Twitch
          </button>
        </div>
      </main>
    )
  }

  // Connecté
  const twitch = getTwitchInfo(user)
  const activeUrl = status?.active ? getAvatarPublicUrl(status.active.image_path) : null
  const currentAvatar = activeUrl ?? twitch.avatarUrl
  const usingCustom = Boolean(activeUrl)

  return (
    <main className="min-h-screen bg-neutral-950 p-6 text-white">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Mon avatar</h1>
          <button
            type="button"
            onClick={signOut}
            className="rounded-lg bg-neutral-800 px-3 py-1.5 text-sm text-neutral-300 transition hover:bg-neutral-700"
          >
            Se déconnecter
          </button>
        </header>

        {/* Avatar actuel */}
        <section className="flex items-center gap-5 rounded-2xl bg-neutral-900 p-5">
          {currentAvatar ? (
            <img
              src={currentAvatar}
              alt={`Avatar de ${twitch.displayName}`}
              className="h-24 w-24 rounded-full object-cover ring-2 ring-[#9146FF]"
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-neutral-800 text-3xl font-bold text-neutral-400 ring-2 ring-[#9146FF]">
              {twitch.displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <p className="text-lg font-semibold">{twitch.displayName}</p>
            <p className="text-sm text-neutral-400">
              {usingCustom
                ? 'Avatar actuel : ta figurine (validée)'
                : 'Avatar actuel : ton avatar Twitch (par défaut)'}
            </p>
          </div>
        </section>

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

        {/* Statut de la dernière demande */}
        {status?.latest && <StatusCard latest={status.latest} />}

        {/* Upload */}
        <section className="rounded-2xl bg-neutral-900 p-5">
          <h2 className="mb-4 font-semibold">
            {usingCustom ? 'Changer mon avatar' : 'Envoyer la photo de ma figurine'}
          </h2>

          {file ? (
            <AvatarCropper
              file={file}
              busy={busy}
              onCancel={() => setFile(null)}
              onConfirm={handleUpload}
            />
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-neutral-700 px-6 py-10 text-center transition hover:border-[#9146FF]">
              <span className="font-medium">Choisir une image</span>
              <span className="text-sm text-neutral-500">JPG, PNG ou WEBP · 2 Mo maximum</span>
              <input
                type="file"
                accept={ALLOWED_MIME_TYPES.join(',')}
                onChange={handleFileSelected}
                className="hidden"
              />
            </label>
          )}
        </section>

        {/* Suppression */}
        {status?.avatars.length > 0 && !file && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={busy}
            className="self-start rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
          >
            Supprimer mon avatar et revenir à celui de Twitch
          </button>
        )}
      </div>
    </main>
  )
}