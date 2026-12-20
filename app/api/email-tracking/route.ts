import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

// Lists tracked sends, newest first. Optional ?contact_id= filter.
export async function GET(req: NextRequest) {
  const contactId = req.nextUrl.searchParams.get('contact_id')
  const limit = Math.min(Number(req.nextUrl.searchParams.get('limit')) || 500, 1000)

  let query = supabaseAdmin.from('email_sends').select('*').order('sent_at', { ascending: false }).limit(limit)
  if (contactId) query = query.eq('contact_id', contactId)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const ids = Array.from(new Set((data || []).map((r) => r.contact_id).filter(Boolean)))
  const names: Record<string, { name: string; company: string }> = {}
  if (ids.length > 0) {
    const { data: contacts } = await supabaseAdmin.from('contacts').select('id, name, company').in('id', ids)
    for (const c of contacts || []) names[c.id] = { name: c.name, company: c.company }
  }

  return NextResponse.json(
    (data || []).map((r) => ({ ...r, contact_name: names[r.contact_id]?.name || null, company: names[r.contact_id]?.company || null }))
  )
}
