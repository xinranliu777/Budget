import { createClient } from '@supabase/supabase-js'

export interface BalancesAuthConfig {
  syncSecret?: string
  supabaseUrl?: string
  supabaseAnonKey?: string
  /** Lowercase emails allowed to use sign-in (no password) for SimpleFIN sync. */
  allowedEmails?: string[]
  /** Production: sign-in sync only when allowlist is set; dev: any signed-in user if allowlist omitted. */
  requireAllowlistForSession?: boolean
}

function firstNonEmpty(...values: (string | undefined)[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return undefined
}

export function balancesAuthConfigFromEnv(env: Record<string, string | undefined>): BalancesAuthConfig {
  const allowedRaw = env.BANK_SYNC_ALLOWED_EMAILS?.trim()
  return {
    syncSecret: env.SYNC_SECRET?.trim(),
    supabaseUrl: firstNonEmpty(env.SUPABASE_URL, env.VITE_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: firstNonEmpty(
      env.SUPABASE_PUBLISHABLE_KEY,
      env.SUPABASE_ANON_KEY,
      env.VITE_SUPABASE_ANON_KEY,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
    allowedEmails: allowedRaw
      ? allowedRaw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
      : undefined,
    requireAllowlistForSession:
      env.BANK_SYNC_ALLOW_ANY_SIGNED_IN !== 'true' &&
      (env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production'),
  }
}

function parseBearer(authorization: string | undefined): string | null {
  if (!authorization?.startsWith('Bearer ')) return null
  const token = authorization.slice('Bearer '.length).trim()
  return token || null
}

async function userFromAccessToken(url: string, anonKey: string, accessToken: string) {
  const supabase = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase.auth.getUser(accessToken)
  if (error || !data.user) return null
  return data.user
}

export type BalancesAuthResult = { ok: true } | { ok: false; status: number; error: string }

/** Server-only: signed-in users (optional email allowlist) or matching SYNC_SECRET. */
export async function authorizeBalancesRequest(
  authorization: string | undefined,
  config: BalancesAuthConfig,
): Promise<BalancesAuthResult> {
  const bearer = parseBearer(authorization)
  if (!bearer) return { ok: false, status: 401, error: 'Sign in to fetch balances, or enter the sync password.' }

  if (config.syncSecret && bearer === config.syncSecret) return { ok: true }

  if (config.supabaseUrl && config.supabaseAnonKey) {
    const user = await userFromAccessToken(config.supabaseUrl, config.supabaseAnonKey, bearer)
    if (user?.email) {
      const email = user.email.toLowerCase()
      const allowed = config.allowedEmails
      if (config.requireAllowlistForSession && !allowed?.length) {
        return {
          ok: false,
          status: 403,
          error: 'SimpleFIN sync by sign-in is limited to household accounts. Use the sync password if you have one.',
        }
      }
      if (!allowed?.length || allowed.includes(email)) return { ok: true }
      return {
        ok: false,
        status: 403,
        error: 'This account cannot use SimpleFIN sync automatically. Enter the sync password or sign in with a household account.',
      }
    }
  }

  if (config.syncSecret) {
    return { ok: false, status: 401, error: 'That sync password does not match the server.' }
  }
  return { ok: false, status: 401, error: 'Sign in to fetch balances, or enter the sync password.' }
}

export function balancesApiConfigured(config: BalancesAuthConfig, accessUrl: string | undefined): boolean {
  if (!accessUrl) return false
  return Boolean(config.syncSecret || (config.supabaseUrl && config.supabaseAnonKey))
}