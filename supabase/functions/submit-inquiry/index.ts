import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false }
})

Deno.serve(req =>
  handle(req, {
    env: name => Deno.env.get(name),
    countByIp: async (ipHash, sinceMs) => {
      const { count, error } = await db
        .from('inquiries')
        .select('id', { count: 'exact', head: true })
        .eq('ip_hash', ipHash)
        .gte('created_at', new Date(Date.now() - sinceMs).toISOString())
      if (error) throw error
      return count ?? 0
    },
    userIdFromToken: async token => (await db.auth.getUser(token)).data.user?.id ?? null,
    insert: async row => ({ error: (await db.from('inquiries').insert(row)).error })
  })
)
