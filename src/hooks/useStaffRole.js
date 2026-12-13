import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

/**
 * Session + rôle dans l'équipe : 'streamer' | 'moderator' | null (aucun accès).
 */
export function useStaffRole() {
  const [state, setState] = useState({ loading: true, user: null, role: null, error: null })

  useEffect(() => {
    let cancelled = false

    async function load(session) {
      const user = session?.user ?? null
      if (!user) {
        if (!cancelled) setState({ loading: false, user: null, role: null, error: null })
        return
      }
      const { data, error } = await supabase
        .from('moderators')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle()
      if (!cancelled) {
        setState({ loading: false, user, role: data?.role ?? null, error: error?.message ?? null })
      }
    }

    supabase.auth.getSession().then(({ data }) => load(data.session))

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return
      // setTimeout : évite d'appeler Supabase directement dans le callback d'auth
      setTimeout(() => load(session), 0)
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  return state
}