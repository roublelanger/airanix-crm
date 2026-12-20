import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getActorName } from '@/lib/apiAuth'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)


// Status changes are overwritten in place, so without this there is no record
// of when (or by whom) a contact became a prospect or client. The dashboard's
// conversion counts read these entries.
async function statusBefore(contactId: string): Promise<string | null> {
  const { data } = await supabase.from('contacts').select('status').eq('id', contactId).maybeSingle()
  return data?.status ?? null
}

async function logStatusChange(request: Request, contactId: string, from: string | null, to: string) {
  if (from === to) return
  const { error } = await supabase.from('interactions').insert({
    contact_id: contactId,
    type: 'status-change',
    notes: `Status changed: ${from ?? 'none'} → ${to}`,
    created_by_name: await getActorName(request),
    metadata: { from, to }
  })
  if (error) console.error('[STATUS-LOG] Failed to record status change:', error.message)
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const { data, error } = await supabase
      .from('contacts')
      .select('id,name,email,phone,company,status,location,designation,industry,remarks,assigned_to,createdAt,updatedAt')
      .eq('id', params.id)
      .single()

    if (error) throw error

    return NextResponse.json(data)
  } catch (error) {
    console.error('Error fetching contact:', error)
    return NextResponse.json({ error: 'Contact not found' }, { status: 404 })
  }
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json()

    const updateData: any = {}
    if (body.name !== undefined) updateData.name = body.name
    if (body.email !== undefined) updateData.email = body.email
    if (body.phone !== undefined) updateData.phone = body.phone
    if (body.company !== undefined) updateData.company = body.company
    if (body.status !== undefined) updateData.status = body.status.toUpperCase()
    if (body.location !== undefined) updateData.location = body.location
    if (body.designation !== undefined) updateData.designation = body.designation
    if (body.industry !== undefined) updateData.industry = body.industry
    if (body.remarks !== undefined) updateData.remarks = body.remarks
    if (body.assigned_to !== undefined) updateData.assigned_to = body.assigned_to

    updateData.updatedAt = new Date().toISOString()

    if (Object.keys(updateData).length === 1) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
    }

    const oldStatus = updateData.status !== undefined ? await statusBefore(params.id) : null

    const { data, error } = await supabase
      .from('contacts')
      .update(updateData)
      .eq('id', params.id)
      .select('id,name,email,phone,company,status,location,designation,industry,remarks,assigned_to,createdAt,updatedAt')

    if (error) throw error

    if (updateData.status !== undefined) await logStatusChange(request, params.id, oldStatus, updateData.status)

    return NextResponse.json(data[0], { status: 200 })
  } catch (error: any) {
    console.error('Error updating contact:', error)
    return NextResponse.json({ error: error.message || 'Failed to update contact' }, { status: 500 })
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json()

    const updateData: any = {}
    if (body.status !== undefined) updateData.status = body.status.toUpperCase()
    if (body.assigned_to !== undefined) updateData.assigned_to = body.assigned_to

    updateData.updatedAt = new Date().toISOString()

    if (Object.keys(updateData).length === 1) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
    }

    const oldStatus = updateData.status !== undefined ? await statusBefore(params.id) : null

    const { data, error } = await supabase
      .from('contacts')
      .update(updateData)
      .eq('id', params.id)
      .select('id,name,email,phone,company,status,location,designation,industry,remarks,assigned_to,createdAt,updatedAt')

    if (error) throw error

    if (updateData.status !== undefined) await logStatusChange(request, params.id, oldStatus, updateData.status)

    return NextResponse.json(data[0], { status: 200 })
  } catch (error: any) {
    console.error('Error patching contact:', error)
    return NextResponse.json({ error: error.message || 'Failed to update contact' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', params.id)

    if (error) throw error

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error: any) {
    console.error('Error deleting contact:', error)
    return NextResponse.json({ error: error.message || 'Failed to delete contact' }, { status: 500 })
  }
}
