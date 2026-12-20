import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Every /api route requires a valid Supabase login token, except the ones
// that must work without a logged-in browser session.
const PUBLIC_PREFIXES = [
  '/api/track/', // open pixel + click redirect, loaded by recipients' mail clients
  '/api/cron/', // Vercel cron; each route checks CRON_SECRET itself
  '/api/password-reset', // forgot-password flow, used before login
  '/api/auth/check-user', // used on the login screen
  '/api/contacts/template' // static CSV template download (plain link, no auth header)
]

// Paths a cron job may call with the CRON_SECRET instead of a user token.
const CRON_PATHS = ['/api/email-tracking/sync']

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  { auth: { persistSession: false, autoRefreshToken: false } }
)

// Used only to confirm the logged-in user is actual CRM staff (has a crm_users
// row). Supabase signups are open, so a valid login alone proves nothing.
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  { auth: { persistSession: false, autoRefreshToken: false } }
)

// Short-lived cache so a page that fires many API calls doesn't validate the
// same token against Supabase every time.
const validTokens = new Map<string, number>()
const TOKEN_TTL_MS = 60_000

type Verdict = 'ok' | 'invalid' | 'not-staff'

async function checkToken(token: string): Promise<Verdict> {
  const cachedUntil = validTokens.get(token)
  if (cachedUntil && cachedUntil > Date.now()) return 'ok'

  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return 'invalid'

  const { data: staff } = await admin.from('crm_users').select('id').eq('id', data.user.id).maybeSingle()
  if (!staff) return 'not-staff'

  if (validTokens.size > 500) validTokens.clear()
  validTokens.set(token, Date.now() + TOKEN_TTL_MS)
  return 'ok'
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next()

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

  if (CRON_PATHS.includes(pathname) && process.env.CRON_SECRET && token === process.env.CRON_SECRET) {
    return NextResponse.next()
  }

  const verdict = await checkToken(token)
  if (verdict === 'invalid') {
    return NextResponse.json({ error: 'Invalid or expired session' }, { status: 401 })
  }
  if (verdict === 'not-staff') {
    return NextResponse.json({ error: 'This account is not a CRM user' }, { status: 403 })
  }
  return NextResponse.next()
}

export const config = { matcher: '/api/:path*' }
