import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = params.id.replace(/\.gif$/i, '')
  if (UUID.test(id)) {
    const { data } = await supabaseAdmin.from('email_sends').select('open_count, opened_at').eq('id', id).single()
    if (data) {
      await supabaseAdmin
        .from('email_sends')
        .update({ open_count: data.open_count + 1, opened_at: data.opened_at || new Date().toISOString() })
        .eq('id', id)
    }
  }
  return new NextResponse(PIXEL, {
    headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' }
  })
}
