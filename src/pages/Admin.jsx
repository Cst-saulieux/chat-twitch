import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, signInWithTwitch, signOut, getAvatarPublicUrl } from '../lib/supabase.js'
import { useStaffRole } from '../hooks/useStaffRole.js'
import TitlesManager from '../components/moderation/TitlesManager.jsx'

const AVATAR_SELECT =
  'id, user_id, twitch_login, image_path, status, is_active, rejection_reason, reviewed_at, created_at, ' +
  'owner:users!user_id(display_name, twitch_avatar_url), reviewer:users!reviewed_by(display_name)'

const MODERATOR_SELECT =
  'user_id, role, created_at, member:users!user_id(display_name, twitch_login, twitch_avatar_url)'

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

// ---------------------------------------------------------------------
// Petits composants d'interface
// ---------------------------------------------------------------------
function Centered({ children }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-white">
      <div className="max-w-md text-center">{children}</div>
    </main>
  )
}

function Notice({ message, onClose }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-lg px-4 py-3 text-sm ${
        message.type === 'error'
          ? 'bg-red-500/10 text-red-200'
          : 'bg-emerald-500/10 text-emerald-200'
      }`}
    >
      <span>{message.text}</span>
      <button type="button" onClick={onClose} className="opacity-70 hover:opacity-100">
        ✕
      </button>
    </div>
  )
}

function Lightbox({ src, onClose }) {
  if (!src) return null
  return (
    <div
      className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/85 p-6"
      onClick={onClose}
    >
      <img src={src} alt="Aperçu agrandi" className="max-h-[90vh] max-w-full rounded-xl" />
    </div>
  )
}

// ---------------------------------------------------------------------
// Carte d'un avatar (à valider ou déjà validé)
// ---------------------------------------------------------------------
function AvatarReviewCard({ avatar, mode, busy, onApprove, onReject, onRevoke, onZoom }) {
  const [reason, setReason] = useState('')
  const url = getAvatarPublicUrl(avatar.image_path)
  const name = avatar.owner?.display_name ?? avatar.twitch_login

  return (
    <article className="flex flex-col gap-4 rounded-2xl bg-neutral-900 p-4 sm:flex-row">
      <div className="flex shrink-0 items-start gap-3">
        <button type="button" onClick={() => onZoom(url)} className="cursor-zoom-in">
          <img
            src={url}
            alt={`Figurine de ${name}`}
            className="h-36 w-36 rounded-xl object-cover"
          />
        </button>
        <img
          src={url}
          alt=""
          title="Aperçu rond"
          className="h-14 w-14 rounded-full object-cover ring-1 ring-neutral-700"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-2">
          {avatar.owner?.twitch_avatar_url && (
            <img
              src={avatar.owner.twitch_avatar_url}
              alt=""
              className="h-6 w-6 rounded-full object-cover"
            />
          )}
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-neutral-500">@{avatar.twitch_login}</p>
        </div>

        <p className="text-xs text-neutral-500">
          {mode === 'pending'
            ? `Envoyé le ${formatDate(avatar.created_at)}`
            : `Validé le ${formatDate(avatar.reviewed_at)}${
                avatar.reviewer?.display_name ? ` par ${avatar.reviewer.display_name}` : ''
              }`}
        </p>

        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          placeholder={
            mode === 'pending'
              ? 'Raison du refus (optionnel)'
              : 'Raison de la révocation (optionnel)'
          }
          className="w-full rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white placeholder:text-neutral-500"
        />

        <div className="flex flex-wrap gap-2">
          {mode === 'pending' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onApprove(avatar.id)}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                Valider
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onReject(avatar.id, reason)}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                Refuser
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRevoke(avatar.id, reason, name)}
              className="rounded-lg border border-red-500/50 px-4 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
            >
              Révoquer
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

// ---------------------------------------------------------------------
// Gestion des modérateurs
// ---------------------------------------------------------------------
function ModeratorsPanel({ moderators, me, isStreamer, onChanged, onMessage }) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleAdd(e) {
    e.preventDefault()
    const value = input.trim().replace(/^@/, '').toLowerCase()
    if (!/^[a-z0-9_]{2,25}$/.test(value)) {
      onMessage({ type: 'error', text: 'Saisis un pseudo Twitch (ou un ID numérique) valide.' })
      return
    }

    setBusy(true)
    try {
      const { data: found, error } = await supabase
        .from('users')
        .select('id, display_name')
        .or(`twitch_login.eq.${value},twitch_id.eq.${value}`)
        .limit(1)
      if (error) throw error

      if (!found?.length) {
        onMessage({
          type: 'error',
          text: 'Aucun compte trouvé : cette personne doit d’abord se connecter une fois sur le site avec Twitch.',
        })
        return
      }

      const target = found[0]
      if (moderators.some((m) => m.user_id === target.id)) {
        onMessage({ type: 'error', text: `${target.display_name} fait déjà partie de l’équipe.` })
        return
      }

      const { error: insertError } = await supabase
        .from('moderators')
        .insert({ user_id: target.id, role: 'moderator', added_by: me.id })
      if (insertError) throw insertError

      setInput('')
      onMessage({ type: 'success', text: `${target.display_name} est maintenant modérateur.` })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de l’ajout.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove(moderator) {
    const name = moderator.member?.display_name ?? 'ce modérateur'
    if (!window.confirm(`Retirer ${name} de l’équipe de modération ?`)) return

    setBusy(true)
    try {
      const { error } = await supabase
        .from('moderators')
        .delete()
        .eq('user_id', moderator.user_id)
      if (error) throw error
      onMessage({ type: 'success', text: `${name} a été retiré de l’équipe.` })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de la suppression.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {isStreamer ? (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 rounded-2xl bg-neutral-900 p-4 sm:flex-row">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pseudo ou ID Twitch du nouveau modérateur"
            className="flex-1 rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white placeholder:text-neutral-500"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="rounded-lg bg-[#9146FF] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#7d37e6] disabled:opacity-50"
          >
            Ajouter
          </button>
        </form>
      ) : (
        <p className="rounded-lg bg-neutral-900 px-4 py-3 text-sm text-neutral-400">
          Seul le streamer peut ajouter ou retirer des modérateurs.
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {moderators.map((m) => {
          const name = m.member?.display_name ?? m.user_id
          const canRemove = isStreamer && m.role !== 'streamer' && m.user_id !== me.id
          return (
            <li
              key={m.user_id}
              className="flex items-center gap-3 rounded-xl bg-neutral-900 px-4 py-3"
            >
              {m.member?.twitch_avatar_url ? (
                <img
                  src={m.member.twitch_avatar_url}
                  alt=""
                  className="h-9 w-9 rounded-full object-cover"
                />
              ) : (
                <div className="h-9 w-9 rounded-full bg-neutral-800" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{name}</p>
                <p className="truncate text-xs text-neutral-500">
                  @{m.member?.twitch_login ?? '?'} · ajouté le {formatDate(m.created_at)}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  m.role === 'streamer'
                    ? 'bg-[#9146FF]/20 text-[#c4a7ff]'
                    : 'bg-neutral-800 text-neutral-300'
                }`}
              >
                {m.role === 'streamer' ? 'Streamer' : 'Modérateur'}
              </span>
              {canRemove && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemove(m)}
                  className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
                >
                  Retirer
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------
// Page d'administration
// ---------------------------------------------------------------------
export default function Admin() {
  const { loading, user, role, error: roleError } = useStaffRole()
  const isStaff = role !== null
  const isStreamer = role === 'streamer'

  const [tab, setTab] = useState('pending')
  const [pending, setPending] = useState([])
  const [approved, setApproved] = useState([])
  const [moderators, setModerators] = useState([])
  const [dataLoading, setDataLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [message, setMessage] = useState(null)
  const [zoomSrc, setZoomSrc] = useState(null)

  const refresh = useCallback(async () => {
    const [p, a, m] = await Promise.all([
      supabase
        .from('avatars')
        .select(AVATAR_SELECT)
        .eq('status', 'pending')
        .order('created_at', { ascending: true }),
      supabase
        .from('avatars')
        .select(AVATAR_SELECT)
        .eq('status', 'approved')
        .eq('is_active', true)
        .order('reviewed_at', { ascending: false }),
      supabase.from('moderators').select(MODERATOR_SELECT).order('created_at', { ascending: true }),
    ])

    const failed = p.error ?? a.error ?? m.error
    if (failed) {
      setMessage({ type: 'error', text: failed.message })
    } else {
      setPending(p.data ?? [])
      setApproved(a.data ?? [])
      setModerators(m.data ?? [])
    }
    setDataLoading(false)
  }, [])

  // Chargement + mise à jour en temps réel (nouvelles demandes, décisions d'un autre modo)
  useEffect(() => {
    if (!isStaff) return undefined
    refresh()
    const channel = supabase
      .channel('admin-avatars')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avatars' }, () => refresh())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [isStaff, refresh])

  async function review(id, status, reason) {
    setBusyId(id)
    setMessage(null)
    const { data, error } = await supabase
      .from('avatars')
      .update({ status, rejection_reason: reason?.trim() || null })
      .eq('id', id)
      .select('id')
    setBusyId(null)

    if (error) {
      setMessage({ type: 'error', text: error.message })
      return
    }
    if (!data?.length) {
      setMessage({
        type: 'error',
        text: 'Action refusée (droits insuffisants ou demande déjà supprimée).',
      })
      return
    }
    await refresh()
  }

  function handleRevoke(id, reason, name) {
    if (!window.confirm(`Révoquer l’avatar de ${name} ? Son avatar Twitch sera utilisé à la place.`)) {
      return
    }
    review(id, 'rejected', reason)
  }

  // ---------------- Rendu ----------------
  if (loading) return <Centered>Chargement…</Centered>

  if (!user) {
    return (
      <Centered>
        <h1 className="text-2xl font-bold">Espace modération</h1>
        <p className="mt-3 text-neutral-400">Connecte-toi avec Twitch pour continuer.</p>
        <button
          type="button"
          onClick={signInWithTwitch}
          className="mt-6 rounded-xl bg-[#9146FF] px-6 py-3 font-semibold text-white transition hover:bg-[#7d37e6]"
        >
          Se connecter avec Twitch
        </button>
      </Centered>
    )
  }

  if (!isStaff) {
    return (
      <Centered>
        <h1 className="text-2xl font-bold">Accès refusé</h1>
        <p className="mt-3 text-neutral-400">
          {roleError ?? 'Ton compte ne fait pas partie de l’équipe de modération.'}
        </p>
        <Link to="/" className="mt-6 inline-block text-[#c4a7ff] underline">
          Retour à l’accueil
        </Link>
      </Centered>
    )
  }

  const tabs = [
    { key: 'pending', label: 'À valider', count: pending.length },
    { key: 'approved', label: 'Validés', count: approved.length },
    { key: 'moderators', label: 'Modérateurs', count: moderators.length },
    { key: 'titles', label: 'Titres', count: null },
  ]

  return (
    <main className="min-h-screen bg-neutral-950 p-6 text-white">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold">Modération</h1>
            <span className="rounded-full bg-[#9146FF]/20 px-2.5 py-0.5 text-xs font-medium text-[#c4a7ff]">
              {isStreamer ? 'Streamer' : 'Modérateur'}
            </span>
          </div>
          <nav className="flex items-center gap-2 text-sm">
            <Link
              to="/"
              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"
            >
              Accueil
            </Link>
            {isStreamer && (
              <Link
                to="/customizer"
                className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"
              >
                Personnaliser l’overlay
              </Link>
            )}
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-300 transition hover:bg-neutral-700"
            >
              Se déconnecter
            </button>
          </nav>
        </header>

        <Notice message={message} onClose={() => setMessage(null)} />

        <div className="flex gap-2 border-b border-neutral-800">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm transition ${
                tab === t.key
                  ? 'border-[#9146FF] text-white'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {t.label}
              {t.count !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    t.key === 'pending' && t.count > 0
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {dataLoading ? (
          <p className="text-neutral-500">Chargement des données…</p>
        ) : (
          <>
            {tab === 'pending' && (
              <div className="flex flex-col gap-4">
                {pending.length === 0 ? (
                  <p className="rounded-2xl bg-neutral-900 p-8 text-center text-neutral-400">
                    Aucune demande en attente.
                  </p>
                ) : (
                  pending.map((a) => (
                    <AvatarReviewCard
                      key={a.id}
                      avatar={a}
                      mode="pending"
                      busy={busyId === a.id}
                      onApprove={(id) => review(id, 'approved')}
                      onReject={(id, reason) => review(id, 'rejected', reason)}
                      onZoom={setZoomSrc}
                    />
                  ))
                )}
              </div>
            )}

            {tab === 'approved' && (
              <div className="flex flex-col gap-4">
                {approved.length === 0 ? (
                  <p className="rounded-2xl bg-neutral-900 p-8 text-center text-neutral-400">
                    Aucun avatar validé pour le moment.
                  </p>
                ) : (
                  approved.map((a) => (
                    <AvatarReviewCard
                      key={a.id}
                      avatar={a}
                      mode="approved"
                      busy={busyId === a.id}
                      onRevoke={handleRevoke}
                      onZoom={setZoomSrc}
                    />
                  ))
                )}
              </div>
            )}

            {tab === 'moderators' && (
              <ModeratorsPanel
                moderators={moderators}
                me={user}
                isStreamer={isStreamer}
                onChanged={refresh}
                onMessage={setMessage}
              />
            )}

            {tab === 'titles' && <TitlesManager />}
          </>
        )}
      </div>

      <Lightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
    </main>
  )
}
