import { supabaseServer } from '@/lib/supabase'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/apiAuth'

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const denied = await requireAdmin(req)
  if (denied) return denied

  try {
    const { id } = params
    const { password } = await req.json()

    if (!password) {
      return NextResponse.json(
        { error: 'Password is required' },
        { status: 400 }
      )
    }

    await supabaseServer.auth.admin.updateUserById(id, {
      password
    })

    return NextResponse.json({ message: 'Password reset successfully' })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
