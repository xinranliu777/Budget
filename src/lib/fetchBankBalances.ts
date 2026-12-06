import { getSupabase, isSupabaseConfigured } from './supabase'

/** Authorization header for GET /api/balances — session JWT when signed in, else optional manual password. */
export async function balancesAuthorizationHeader(manualSyncPassword?: string): Promise<string> {
  if (isSupabaseConfigured()) {
    const { data } = await getSupabase().auth.getSession()
    const token = data.session?.access_token
    if (token) return `Bearer ${token}`
  }
  const manual = manualSyncPassword?.trim()
  if (manual) return `Bearer ${manual}`
  throw new Error('Sign in to use bank sync, or enter the sync password below.')
}