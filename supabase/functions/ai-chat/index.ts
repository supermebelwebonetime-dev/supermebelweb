import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

Deno.serve(req =>
  handle(req, {
    env: name => Deno.env.get(name),
    rpc: (fn, args) => db.rpc(fn, args),
    fetch
  })
)
