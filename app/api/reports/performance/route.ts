import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// One source of truth for time: an activity's own created_at, i.e. the moment
// the call / meeting / email / status change was logged. Nothing is estimated.
// 'imported-call' is deliberately absent: those are historical sheet rows whose
// real call dates were never captured.
const CALL_TYPES = ['follow-up-call', 'call-not-received', 'cold-call-not-interested']
const TRACKED_TYPES = [...CALL_TYPES, 'meeting-booked', 'meeting-happened', 'email', 'email-sent', 'status-change']

// What counts as a conversion, by the status a contact moves INTO.
const PROSPECT_STATUSES = ['LEAD']
const CLIENT_STATUSES = ['ACTIVE', 'CLOSED']

type Granularity = 'daily' | 'weekly' | 'monthly'
const DEFAULT_PERIODS: Record<Granularity, number> = { daily: 14, weekly: 8, monthly: 6 }
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

const DAY_FMT = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const MONTH_FMT = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short', year: 'numeric' })

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const parseYmd = (s: string) => new Date(`${s}T00:00:00Z`)

// Timestamps may come back without a zone; treat those as UTC, like the rest of the app.
function parseTs(ts: string) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`)
}

function bucketKey(ts: string, g: Granularity): string {
  const istDate = new Date(parseTs(ts).getTime() + IST_OFFSET_MS)
  const day = ymd(istDate)
  if (g === 'daily') return day
  if (g === 'monthly') return day.slice(0, 7)
  const d = parseYmd(day)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) // back to Monday
  return ymd(d)
}

function bucketLabel(key: string, g: Granularity): string {
  if (g === 'monthly') return MONTH_FMT.format(parseYmd(`${key}-01`))
  const label = DAY_FMT.format(parseYmd(key))
  return g === 'weekly' ? `Week of ${label}` : label
}

// Newest first, ending with the bucket that contains "now" (IST).
function buildBucketKeys(g: Granularity, count: number): string[] {
  const nowKey = bucketKey(new Date().toISOString(), g)
  const keys: string[] = []
  for (let i = 0; i < count; i++) {
    if (g === 'monthly') {
      const d = parseYmd(`${nowKey}-01`)
      d.setUTCMonth(d.getUTCMonth() - i)
      keys.push(ymd(d).slice(0, 7))
    } else {
      const d = parseYmd(nowKey)
      d.setUTCDate(d.getUTCDate() - i * (g === 'weekly' ? 7 : 1))
      keys.push(ymd(d))
    }
  }
  return keys
}

const emptyCounts = () => ({
  calls: 0, connected: 0, notReceived: 0, notInterested: 0,
  meetingsBooked: 0, meetingsHeld: 0, emails: 0, prospects: 0, clients: 0
})
type Counts = ReturnType<typeof emptyCounts>

// A rate with nothing to divide by is "not available" (null), never 0%.
const connectRate = (c: Counts) => (c.calls > 0 ? Math.round((c.connected / c.calls) * 1000) / 10 : null)

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) return out
  }
}

function applyActivity(c: Counts, type: string, to: string | null) {
  if (type === 'follow-up-call') { c.calls++; c.connected++ }
  else if (type === 'call-not-received') { c.calls++; c.notReceived++ }
  else if (type === 'cold-call-not-interested') { c.calls++; c.notInterested++ }
  else if (type === 'meeting-booked') c.meetingsBooked++
  else if (type === 'meeting-happened') c.meetingsHeld++
  else if (type === 'email' || type === 'email-sent') c.emails++
  else if (type === 'status-change' && to) {
    if (PROSPECT_STATUSES.includes(to)) c.prospects++
    if (CLIENT_STATUSES.includes(to)) c.clients++
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const g: Granularity = (['daily', 'weekly', 'monthly'] as const).find(x => x === searchParams.get('granularity')) || 'daily'
    const requested = parseInt(searchParams.get('periods') || '', 10)
    const periods = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 60) : DEFAULT_PERIODS[g]

    const keys = buildBucketKeys(g, periods)
    const oldestKey = keys[keys.length - 1]
    const windowStart = new Date(`${g === 'monthly' ? `${oldestKey}-01` : oldestKey}T00:00:00+05:30`)

    const rows = await fetchAll<{ type: string; created_by_name: string | null; created_at: string; contact_id: string | null; metadata: any }>(
      (from, to) => supabase
        .from('interactions')
        .select('type, created_by_name, created_at, contact_id, metadata')
        .in('type', TRACKED_TYPES)
        .gte('created_at', windowStart.toISOString())
        .order('created_at', { ascending: true })
        .range(from, to)
    )

    const byPeriod: Record<string, Counts> = Object.fromEntries(keys.map(k => [k, emptyCounts()]))
    const byRep: Record<string, Counts> = {}
    const totals = emptyCounts()

    for (const row of rows) {
      const key = bucketKey(row.created_at, g)
      if (!byPeriod[key]) continue
      const to = typeof row.metadata?.to === 'string' ? row.metadata.to : null
      const rep = row.created_by_name || 'Unknown'
      byRep[rep] = byRep[rep] || emptyCounts()
      for (const target of [byPeriod[key], byRep[rep], totals]) applyActivity(target, row.type, to)
    }

    // Conversions that happened before status changes were being logged have no
    // date, so they can't appear in the periods above. Report them separately
    // instead of guessing: contacts currently in a prospect/client status that
    // have no logged change into it.
    const loggedInto = await fetchAll<{ contact_id: string | null; metadata: any }>(
      (from, to) => supabase.from('interactions').select('contact_id, metadata').eq('type', 'status-change').range(from, to)
    )
    const datedIds = new Set(loggedInto.filter(r => r.contact_id && typeof r.metadata?.to === 'string').map(r => `${r.contact_id}|${r.metadata.to}`))

    const current = await fetchAll<{ id: string; status: string }>(
      (from, to) => supabase.from('contacts').select('id, status').in('status', [...PROSPECT_STATUSES, ...CLIENT_STATUSES]).range(from, to)
    )
    const snapshot = (statuses: string[]) => {
      const mine = current.filter(c => statuses.includes(c.status))
      return { current: mine.length, undated: mine.filter(c => !datedIds.has(`${c.id}|${c.status}`)).length }
    }

    return NextResponse.json({
      granularity: g,
      periods: keys.map(k => ({ key: k, label: bucketLabel(k, g), ...byPeriod[k], connectRate: connectRate(byPeriod[k]) })),
      totals: { ...totals, connectRate: connectRate(totals) },
      reps: Object.entries(byRep)
        .map(([name, c]) => ({ name, ...c, connectRate: connectRate(c) }))
        .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name)),
      snapshot: { prospects: snapshot(PROSPECT_STATUSES), clients: snapshot(CLIENT_STATUSES) },
      definitions: { prospectStatuses: PROSPECT_STATUSES, clientStatuses: CLIENT_STATUSES }
    })
  } catch (error: any) {
    console.error('[PERFORMANCE] Error:', error)
    return NextResponse.json({ error: error.message || 'Failed to build performance report' }, { status: 500 })
  }
}
