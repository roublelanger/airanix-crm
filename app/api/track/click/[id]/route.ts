import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyUrl } from '@/lib/emailTracking'

export const dynamic = 'force-dynamic'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const url = req.nextUrl.searchParams.get('u') || ''
  const sig = req.nextUrl.searchParams.get('s') || ''

  if (!/^https?:\/\//i.test(url) || !verifyUrl(url, sig)) {
    return new NextResponse('Invalid link', { status: 400 })
  }

  if (UUID.test(params.id)) {
    const { data } = await supabaseAdmin.from('email_sends').select('click_count, clicked_at').eq('id', params.id).single()
    if (data) {
      await supabaseAdmin
        .from('email_sends')
        .update({ click_count: data.click_count + 1, clicked_at: data.clicked_at || new Date().toISOString() })
        .eq('id', params.id)
    }
  }
  return NextResponse.redirect(url, 302)
}
