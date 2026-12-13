import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY manquantes (fichier .env).'
  )
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// ---------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------
export const AVATAR_BUCKET = 'avatars'
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024 // 2 Mo
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const AVATAR_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
}

const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

// ---------------------------------------------------------------------
// Authentification Twitch
// ---------------------------------------------------------------------
export function signInWithTwitch() {
  return supabase.auth.signInWithOAuth({
    provider: 'twitch',
    options: { redirectTo: window.location.origin },
  })
}

export function signOut() {
  return supabase.auth.signOut()
}

/** Extrait les infos Twitch depuis l'utilisateur Supabase. */
export function getTwitchInfo(user) {
  const meta = user?.user_metadata ?? {}
  const login = meta.preferred_username ?? meta.user_name ?? meta.name ?? null

  return {
    id: meta.provider_id ?? meta.sub ?? null,
    login: login ? String(login).toLowerCase() : null,
    displayName: meta.name ?? meta.full_name ?? login ?? 'Viewer',
    avatarUrl: meta.avatar_url ?? meta.picture ?? null,
  }
}

// ---------------------------------------------------------------------
// Avatars : lecture et statut
// ---------------------------------------------------------------------
export function getAvatarPublicUrl(path) {
  if (!path) return null
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl
}

/**
 * Récupère tous les avatars du viewer et calcule son statut :
 * - active       : l'avatar validé actuellement affiché (ou null → avatar Twitch)
 * - latest       : la demande la plus récente (pending / approved / rejected)
 * - pendingCount : nombre de demandes en attente
 */
export async function fetchAvatarStatus(userId) {
  const { data, error } = await supabase
    .from('avatars')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error

  const avatars = data ?? []
  return {
    avatars,
    active:
      avatars.find((a) => a.is_active && a.status === AVATAR_STATUS.APPROVED) ?? null,
    latest: avatars[0] ?? null,
    pendingCount: avatars.filter((a) => a.status === AVATAR_STATUS.PENDING).length,
  }
}

// ---------------------------------------------------------------------
// Avatars : upload et suppression
// ---------------------------------------------------------------------

/** Retourne un message d'erreur (string) ou null si le fichier est valide. */
export function validateImageFile(file) {
  if (!file) return 'Aucun fichier sélectionné.'
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    return 'Format non pris en charge : utilise un fichier JPG, PNG ou WEBP.'
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return 'Image trop lourde : 2 Mo maximum.'
  }
  return null
}

/**
 * Envoie l'image recadrée dans le Storage, puis crée la demande
 * en base (le statut "pending" est forcé côté serveur).
 */
export async function uploadAvatar(userId, blob) {
  const extension = EXTENSIONS[blob.type]
  if (!extension) throw new Error('Format d’image non pris en charge.')
  if (blob.size > MAX_AVATAR_BYTES) throw new Error('Image trop lourde : 2 Mo maximum.')

  // Chemin imposé par les policies : <user_id>/<fichier>
  const path = `${userId}/${crypto.randomUUID()}.${extension}`

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, blob, { contentType: blob.type, cacheControl: '3600', upsert: false })
  if (uploadError) throw uploadError

  const { data, error: insertError } = await supabase
    .from('avatars')
    .insert({ user_id: userId, image_path: path })
    .select()
    .single()

  if (insertError) {
    // On nettoie le fichier orphelin si l'enregistrement en base échoue
    await supabase.storage.from(AVATAR_BUCKET).remove([path])
    throw insertError
  }

  return data
}

/** Supprime tous les avatars personnalisés du viewer (retour à l'avatar Twitch). */
export async function deleteMyAvatars(userId) {
  const { data: rows, error: selectError } = await supabase
    .from('avatars')
    .select('id, image_path')
    .eq('user_id', userId)
  if (selectError) throw selectError
  if (!rows || rows.length === 0) return

  const { error: deleteError } = await supabase
    .from('avatars')
    .delete()
    .eq('user_id', userId)
  if (deleteError) throw deleteError

  const { error: storageError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .remove(rows.map((r) => r.image_path))
  if (storageError) console.warn('Fichiers non supprimés du Storage :', storageError)
}