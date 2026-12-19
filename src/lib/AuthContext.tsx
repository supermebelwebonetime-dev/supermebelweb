import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export interface Profile {
  id: string
  display_name: string | null
  phone: string | null
  preferred_locale: 'ru' | 'kk'
  email: string | null
  created_at: string
}

interface AuthValue {
  configured: boolean
  loading: boolean
  session: Session | null
  user: User | null
  profile: Profile | null
  isAdmin: boolean
  adminVerified: boolean
  refreshAdminVerification: () => Promise<void>
  /** true, когда проверка прав администратора завершена */
  checked: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminVerified, setAdminVerified] = useState(false)
  const [checked, setChecked] = useState(false)
  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const load = useCallback(async () => {
    if (!supabase || !userId) {
      setProfile(null)
      setIsAdmin(false)
      setAdminVerified(false)
      setChecked(true)
      return
    }
    const [p, a] = await Promise.all([
      supabase.from('profiles').select('id, display_name, phone, preferred_locale, email, created_at').eq('id', userId).maybeSingle(),
      supabase.from('admin_members').select('user_id').eq('user_id', userId).maybeSingle()
    ])
    const admin = Boolean(a.data)
    setProfile((p.data as Profile | null) ?? null)
    setIsAdmin(admin)
    if (admin) {
      const { data, error } = await supabase.functions.invoke('admin-2fa', { body: { action: 'status' } })
      setAdminVerified(!error && data?.verified === true)
    } else {
      setAdminVerified(false)
    }
    setChecked(true)
  }, [userId])

  useEffect(() => {
    setChecked(false)
    void load()
  }, [load])

  const refreshAdminVerification = useCallback(async () => {
    if (!supabase || !userId || !isAdmin) {
      setAdminVerified(false)
      return
    }
    const { data, error } = await supabase.functions.invoke('admin-2fa', { body: { action: 'status' } })
    setAdminVerified(!error && data?.verified === true)
  }, [userId, isAdmin])

  const value = useMemo<AuthValue>(
    () => ({
      configured: Boolean(supabase),
      loading,
      session,
      user: session?.user ?? null,
      profile,
      isAdmin,
      adminVerified,
      refreshAdminVerification,
      checked,
      refreshProfile: load,
      signOut: async () => {
        if (supabase) await supabase.auth.signOut()
      }
    }),
    [loading, session, profile, isAdmin, adminVerified, refreshAdminVerification, checked, load]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth вне AuthProvider')
  return v
}
