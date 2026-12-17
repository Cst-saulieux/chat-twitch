import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase.js'

// ---------------------------------------------------------------------
// Schéma Supabase :
//   custom_titles : id, label, color, bg_color, created_at
//   viewer_titles : twitch_login (PK, minuscules), title_id (FK -> custom_titles.id
//                   ON DELETE SET NULL), updated_at
// ---------------------------------------------------------------------
const TITLES_TABLE = 'custom_titles'
const VIEWER_TITLES_TABLE = 'viewer_titles'
const DEFAULT_COLOR = '#ffffff'
const DEFAULT_BG = '#9146FF'

function normalizeLogin(value) {
  return value.trim().replace(/^@/, '').toLowerCase()
}

// ---------------------------------------------------------------------
// Petits composants
// ---------------------------------------------------------------------
function TitleBadge({ label, color, bgColor }) {
  return (
    <span
      className="inline-block max-w-full truncate rounded-full px-3 py-1 text-xs font-semibold"
      style={{ color: color || DEFAULT_COLOR, backgroundColor: bgColor || DEFAULT_BG }}
    >
      {label || 'Aperçu'}
    </span>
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

function ColorField({ label, value, onChange }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-neutral-300">
      {label}
      <div className="flex items-center gap-2 rounded-lg bg-neutral-800 px-2 py-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={7}
          className="w-24 bg-transparent text-sm uppercase text-white outline-none"
        />
      </div>
    </label>
  )
}

const inputClass =
  'w-full rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white placeholder:text-neutral-500 outline-none focus:ring-2 focus:ring-[#9146FF]'
const primaryBtn =
  'rounded-lg bg-[#9146FF] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#7d37e6] disabled:opacity-50'
const dangerBtn =
  'rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-300 transition hover:bg-red-500/10 disabled:opacity-50'
const ghostBtn =
  'rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition hover:bg-neutral-800 disabled:opacity-50'

// ---------------------------------------------------------------------
// Section 1 : création des titres
// ---------------------------------------------------------------------
function CreateTitlesSection({ titles, busy, setBusy, onChanged, onMessage }) {
  const [label, setLabel] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [bgColor, setBgColor] = useState(DEFAULT_BG)

  async function handleAdd(e) {
    e.preventDefault()
    const name = label.trim()
    if (!name) {
      onMessage({ type: 'error', text: 'Le nom du titre est obligatoire.' })
      return
    }
    if (titles.some((t) => t.label.toLowerCase() === name.toLowerCase())) {
      onMessage({ type: 'error', text: 'Un titre avec ce nom existe déjà.' })
      return
    }

    setBusy(true)
    try {
      const { error } = await supabase
        .from(TITLES_TABLE)
        .insert({ label: name, color, bg_color: bgColor })
      if (error) throw error
      setLabel('')
      onMessage({ type: 'success', text: `Titre « ${name} » créé.` })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de la création.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(title) {
    const { count } = await supabase
      .from(VIEWER_TITLES_TABLE)
      .select('twitch_login', { count: 'exact', head: true })
      .eq('title_id', title.id)
    const warning =
      (count ?? 0) > 0
        ? `Supprimer le titre « ${title.label} » ? Il sera retiré de ${count} viewer(s).`
        : `Supprimer le titre « ${title.label} » ?`
    if (!window.confirm(warning)) return

    setBusy(true)
    try {
      const { error } = await supabase.from(TITLES_TABLE).delete().eq('id', title.id)
      if (error) throw error
      onMessage({ type: 'success', text: `Titre « ${title.label} » supprimé.` })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de la suppression.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-neutral-900 p-5">
      <div>
        <h2 className="text-lg font-bold text-white">1. Créer des titres</h2>
        <p className="text-sm text-neutral-400">
          Définis les badges disponibles, puis attribue-les à tes viewers.
        </p>
      </div>

      <form onSubmit={handleAdd} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <label className="flex flex-col gap-1 text-sm text-neutral-300">
            Nom
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={30}
              placeholder="Ex : Légende, Collectionneur…"
              className={inputClass}
            />
          </label>
          <ColorField label="Couleur du texte" value={color} onChange={setColor} />
          <ColorField label="Couleur de fond" value={bgColor} onChange={setBgColor} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-neutral-400">
            Aperçu :
            <TitleBadge label={label.trim() || 'Aperçu'} color={color} bgColor={bgColor} />
          </div>
          <button type="submit" disabled={busy || !label.trim()} className={primaryBtn}>
            Ajouter
          </button>
        </div>
      </form>

      <div className="border-t border-neutral-800 pt-4">
        <h3 className="mb-3 text-sm font-semibold text-neutral-300">
          Titres existants ({titles.length})
        </h3>
        {titles.length === 0 ? (
          <p className="rounded-lg bg-neutral-800/50 px-4 py-6 text-center text-sm text-neutral-500">
            Aucun titre pour le moment.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {titles.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-neutral-800/60 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <TitleBadge label={t.label} color={t.color} bgColor={t.bg_color} />
                  <span className="hidden truncate text-xs text-neutral-500 sm:inline">
                    {t.color} / {t.bg_color}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(t)}
                  className={dangerBtn}
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Section 2 : attribution des titres
// ---------------------------------------------------------------------
function AssignTitlesSection({ titles, viewers, busy, setBusy, onChanged, onMessage }) {
  const [login, setLogin] = useState('')
  const [titleId, setTitleId] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editTitleId, setEditTitleId] = useState('')

  const titlesById = useMemo(() => new Map(titles.map((t) => [t.id, t])), [titles])

  async function handleAssign(e) {
    e.preventDefault()
    const value = normalizeLogin(login)
    if (!/^[a-z0-9_]{2,25}$/.test(value)) {
      onMessage({ type: 'error', text: 'Saisis un pseudo Twitch valide.' })
      return
    }
    if (!titleId) {
      onMessage({ type: 'error', text: 'Choisis un titre à attribuer.' })
      return
    }

    setBusy(true)
    try {
      const { error } = await supabase
        .from(VIEWER_TITLES_TABLE)
        .upsert(
          { twitch_login: value, title_id: titleId, updated_at: new Date().toISOString() },
          { onConflict: 'twitch_login' },
        )
      if (error) throw error

      setLogin('')
      onMessage({
        type: 'success',
        text: `Titre « ${titlesById.get(titleId)?.label ?? ''} » attribué à @${value}.`,
      })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de l’attribution.' })
    } finally {
      setBusy(false)
    }
  }

  async function updateViewerTitle(viewer, newTitleId, successText) {
    setBusy(true)
    try {
      const { error } = await supabase
        .from(VIEWER_TITLES_TABLE)
        .update({ title_id: newTitleId, updated_at: new Date().toISOString() })
        .eq('twitch_login', viewer.twitch_login)
      if (error) throw error
      setEditingId(null)
      onMessage({ type: 'success', text: successText })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de la mise à jour.' })
    } finally {
      setBusy(false)
    }
  }

  function startEdit(viewer) {
    setEditingId(viewer.twitch_login)
    setEditTitleId(viewer.title_id ?? '')
  }

  async function handleRemove(viewer) {
    const name = `@${viewer.twitch_login}`
    if (!window.confirm(`Retirer le titre de ${name} ?`)) return

    setBusy(true)
    try {
      const { error } = await supabase
        .from(VIEWER_TITLES_TABLE)
        .delete()
        .eq('twitch_login', viewer.twitch_login)
      if (error) throw error
      onMessage({ type: 'success', text: `Titre retiré à ${name}.` })
      await onChanged()
    } catch (err) {
      onMessage({ type: 'error', text: err.message ?? 'Échec de la suppression.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-neutral-900 p-5">
      <div>
        <h2 className="text-lg font-bold text-white">2. Attribuer un titre</h2>
        <p className="text-sm text-neutral-400">
          Associe un titre à un viewer grâce à son pseudo Twitch.
        </p>
      </div>

      <form onSubmit={handleAssign} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input
          type="text"
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          placeholder="Pseudo Twitch (ex : monviewer)"
          className={inputClass}
        />
        <select
          value={titleId}
          onChange={(e) => setTitleId(e.target.value)}
          disabled={titles.length === 0}
          className={inputClass}
        >
          <option value="">
            {titles.length === 0 ? 'Crée d’abord un titre' : 'Choisir un titre…'}
          </option>
          {titles.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy || !login.trim() || !titleId}
          className={primaryBtn}
        >
          Attribuer
        </button>
      </form>

      {titleId && titlesById.get(titleId) && (
        <div className="flex items-center gap-2 text-sm text-neutral-400">
          Aperçu :
          <TitleBadge
            label={titlesById.get(titleId).label}
            color={titlesById.get(titleId).color}
            bgColor={titlesById.get(titleId).bg_color}
          />
        </div>
      )}

      <div className="border-t border-neutral-800 pt-4">
        <h3 className="mb-3 text-sm font-semibold text-neutral-300">
          Viewers avec un titre ({viewers.length})
        </h3>
        {viewers.length === 0 ? (
          <p className="rounded-lg bg-neutral-800/50 px-4 py-6 text-center text-sm text-neutral-500">
            Aucun viewer n’a de titre pour le moment.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {viewers.map((v) => {
              const title = titlesById.get(v.title_id)
              const name = `@${v.twitch_login}`
              const isEditing = editingId === v.twitch_login
              return (
                <li
                  key={v.twitch_login}
                  className="flex flex-col gap-3 rounded-xl bg-neutral-800/60 px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-white">{name}</p>
                  </div>

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editTitleId}
                        onChange={(e) => setEditTitleId(e.target.value)}
                        className="rounded-lg bg-neutral-800 px-3 py-1.5 text-sm text-white outline-none focus:ring-2 focus:ring-[#9146FF]"
                      >
                        {titles.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !editTitleId}
                        onClick={() =>
                          updateViewerTitle(v, editTitleId, `Titre de ${name} mis à jour.`)
                        }
                        className="rounded-lg bg-[#9146FF] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#7d37e6] disabled:opacity-50"
                      >
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditingId(null)}
                        className={ghostBtn}
                      >
                        Annuler
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {title ? (
                        <TitleBadge
                          label={title.label}
                          color={title.color}
                          bgColor={title.bg_color}
                        />
                      ) : (
                        <span className="text-xs text-neutral-500">Titre introuvable</span>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEdit(v)}
                        className={ghostBtn}
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemove(v)}
                        className={dangerBtn}
                      >
                        Retirer
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------
export default function TitlesManager() {
  const [titles, setTitles] = useState([])
  const [viewers, setViewers] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const refresh = useCallback(async () => {
    const [t, v] = await Promise.all([
      supabase
        .from(TITLES_TABLE)
        .select('id, label, color, bg_color, created_at')
        .order('created_at', { ascending: true }),
      supabase
        .from(VIEWER_TITLES_TABLE)
        .select('twitch_login, title_id, updated_at')
        .not('title_id', 'is', null)
        .order('twitch_login', { ascending: true }),
    ])

    const failed = t.error ?? v.error
    if (failed) {
      setMessage({ type: 'error', text: failed.message })
    } else {
      setTitles(t.data ?? [])
      setViewers(v.data ?? [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  if (loading) {
    return <p className="rounded-2xl bg-neutral-900 p-6 text-neutral-500">Chargement…</p>
  }

  return (
    <div className="flex flex-col gap-6 text-white">
      <Notice message={message} onClose={() => setMessage(null)} />

      <CreateTitlesSection
        titles={titles}
        busy={busy}
        setBusy={setBusy}
        onChanged={refresh}
        onMessage={setMessage}
      />

      <AssignTitlesSection
        titles={titles}
        viewers={viewers}
        busy={busy}
        setBusy={setBusy}
        onChanged={refresh}
        onMessage={setMessage}
      />
    </div>
  )
}
