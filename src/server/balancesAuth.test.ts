import { describe, expect, it } from 'vitest'
import { authorizeBalancesRequest } from './balancesAuth'

describe('authorizeBalancesRequest', () => {
  it('accepts the household sync password without Supabase', async () => {
    const result = await authorizeBalancesRequest('Bearer house-secret', { syncSecret: 'house-secret' })
    expect(result).toEqual({ ok: true })
  })

  it('requires an allowlist in production before any sign-in sync', async () => {
    const result = await authorizeBalancesRequest('Bearer not-a-jwt-we-mock', {
      syncSecret: 'house-secret',
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon',
      requireAllowlistForSession: true,
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.status).toBe(401)
    }
  })
})