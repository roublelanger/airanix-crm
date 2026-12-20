import { NextRequest, NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase'

// Returns null when the caller is a logged-in admin, otherwise the error
// response to send back. Middleware already rejects requests with no valid
// login token; this adds the role check for the dangerous routes.
export async function requireAdmin(req: NextRequest): Promise<NextResponse | null> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token || !supabaseServer) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const { data, error } = await supabaseServer.auth.getUser(token)
  if (error || !data.user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const { data: profile } = await supabaseServer
    .from('crm_users')
    .select('role')
    .eq('id', data.user.id)
    .single()

  if (profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
  }
  return null
}
