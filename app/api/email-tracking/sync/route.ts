import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { ImapFlow } from 'imapflow'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

const LOOKBACK_DAYS = 30
const MIN_INTERVAL_MS = 60_000
let lastRun = 0

const MSG_ID = /<([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})@airanix\.com>/gi

function idsIn(text: string) {
  return Array.from(text.matchAll(MSG_ID)).map((m) => m[1].toLowerCase())
}

// Scans the Gmail inbox for replies and bounce notices to emails sent from the
// CRM. Called by the daily cron and by the email report page on load.
export async function GET(req: NextRequest) {
  const isCron = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`
  if (!isCron && Date.now() - lastRun < MIN_INTERVAL_MS) {
    return NextResponse.json({ skipped: 'recently synced' })
  }
  lastRun = Date.now()

  const user = process.env.EMAIL_USER
  const pass = process.env.EMAIL_PASSWORD
  if (!user || !pass) {
    return NextResponse.json({ error: 'EMAIL_USER / EMAIL_PASSWORD are not configured' }, { status: 500 })
  }

  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000)
  const { data: sends, error } = await supabaseAdmin
    .from('email_sends')
    .select('id, recipient_email, sent_at, replied_at, bounced_at')
    .gte('sent_at', since.toISOString())
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!sends || sends.length === 0) return NextResponse.json({ replies: 0, bounces: 0 })

  const byId = new Map(sends.map((s) => [s.id, s]))
  const repliedIds = new Set<string>()
  const bouncedIds = new Set<string>()

  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user, pass }, logger: false })
  try {
    await client.connect()
    const lock = await client.getMailboxLock('INBOX')
    try {
      const bounceUids: number[] = []
      for await (const msg of client.fetch({ since }, { uid: true, envelope: true, headers: ['references', 'in-reply-to'] })) {
        const from = (msg.envelope?.from?.[0]?.address || '').toLowerCase()

        if (/mailer-daemon|postmaster/.test(from)) {
          bounceUids.push(msg.uid)
          continue
        }

        const inReplyTo = (msg.envelope?.inReplyTo || '') + ' ' + (msg.headers?.toString('utf8') || '')
        const linked = idsIn(inReplyTo).filter((id) => byId.has(id))
        if (linked.length > 0) {
          linked.forEach((id) => repliedIds.add(id))
          continue
        }

        // Gmail doesn't always preserve our Message-ID; fall back to matching the
        // sender against the most recent send to that address before this message.
        const when = msg.envelope?.date ? new Date(msg.envelope.date).getTime() : 0
        const candidate = sends
          .filter((s) => s.recipient_email === from && new Date(s.sent_at).getTime() <= when)
          .sort((a, b) => +new Date(b.sent_at) - +new Date(a.sent_at))[0]
        if (candidate) repliedIds.add(candidate.id)
      }

      // A bounce notice quotes the original message headers, including our Message-ID.
      for (const uid of bounceUids) {
        const bounce = await client.fetchOne(String(uid), { source: true }, { uid: true })
        if (bounce && bounce.source) {
          for (const id of idsIn(bounce.source.toString('utf8'))) if (byId.has(id)) bouncedIds.add(id)
        }
      }
    } finally {
      lock.release()
    }
    await client.logout()
  } catch (e: any) {
    console.error('[EMAIL-SYNC] IMAP error:', e.message)
    return NextResponse.json({ error: `IMAP failed: ${e.message}` }, { status: 500 })
  }

  const now = new Date().toISOString()
  const newReplies = [...repliedIds].filter((id) => !byId.get(id)?.replied_at)
  const newBounces = [...bouncedIds].filter((id) => !byId.get(id)?.bounced_at)
  if (newReplies.length) await supabaseAdmin.from('email_sends').update({ replied_at: now }).in('id', newReplies)
  if (newBounces.length) await supabaseAdmin.from('email_sends').update({ bounced_at: now }).in('id', newBounces)

  return NextResponse.json({ replies: newReplies.length, bounces: newBounces.length })
}
