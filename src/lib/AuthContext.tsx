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
  permissions: string[]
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
  const [permissions, setPermissions] = useState<string[]>([])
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
      setPermissions([])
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
      const verified = !error && data?.verified === true
      setAdminVerified(verified)
      if (verified) {
        const { data: roleRows } = await supabase.from('user_roles').select('role_key').eq('user_id', userId)
        const keys = (roleRows ?? []).map(r => r.role_key as string)
        const { data: permissionRows } = await supabase.from('app_role_permissions').select('permission_key').in('role_key', keys.length ? keys : ['__none__'])
        setPermissions([...new Set((permissionRows ?? []).map(r => r.permission_key as string))])
      } else setPermissions([])
    } else {
      setAdminVerified(false)
      setPermissions([])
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
    const verified = !error && data?.verified === true
    setAdminVerified(verified)
    if (verified) {
      const { data: roleRows } = await supabase.from('user_roles').select('role_key').eq('user_id', userId)
      const keys = (roleRows ?? []).map(r => r.role_key as string)
      const { data: permissionRows } = await supabase.from('app_role_permissions').select('permission_key').in('role_key', keys.length ? keys : ['__none__'])
      setPermissions([...new Set((permissionRows ?? []).map(r => r.permission_key as string))])
    } else setPermissions([])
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
      permissions,
      refreshAdminVerification,
      checked,
      refreshProfile: load,
      signOut: async () => {
        if (supabase) await supabase.auth.signOut()
      }
    }),
    [loading, session, profile, isAdmin, adminVerified, permissions, refreshAdminVerification, checked, load]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth вне AuthProvider')
  return v
}
