import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  // Fails loudly in dev; on Vercel it means the two VITE_ variables were not set.
  console.error('Faltam VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no ambiente.')
}

/** Private bucket that holds the uploaded documents. */
export const DOCUMENTS_BUCKET = 'documentos'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'auxilio-atleta-staff' },
})
