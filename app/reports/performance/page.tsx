'use client'

import { useState, useEffect } from 'react'

type Granularity = 'daily' | 'weekly' | 'monthly'

interface Counts {
  calls: number
  connected: number
  notReceived: number
  notInterested: number
  meetingsBooked: number
  meetingsHeld: number
  emails: number
  prospects: number
  clients: number
  connectRate: number | null
}

interface Report {
  granularity: Granularity
  periods: (Counts & { key: string; label: string })[]
  totals: Counts
  reps: (Counts & { name: string })[]
  snapshot: { prospects: { current: number; undated: number }; clients: { current: number; undated: number } }
  definitions: { prospectStatuses: string[]; clientStatuses: string[] }
}

const RANGES: { value: Granularity; label: string; hint: string }[] = [
  { value: 'daily', label: 'Daily', hint: 'last 14 days' },
  { value: 'weekly', label: 'Weekly', hint: 'last 8 weeks' },
  { value: 'monthly', label: 'Monthly', hint: 'last 6 months' }
]

// Counts show 0 when nothing happened; a rate with no calls behind it shows a dash.
const rate = (v: number | null) => (v === null ? '—' : `${v}%`)

const cell: React.CSSProperties = { padding: '10px 12px', textAlign: 'right', fontSize: '14px', borderBottom: '1px solid #f1f5f9' }
const head: React.CSSProperties = { ...cell, fontWeight: 600, color: '#6b7280', fontSize: '12px', background: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.03em' }
const left: React.CSSProperties = { textAlign: 'left' }

export default function PerformancePage() {
  const [granularity, setGranularity] = useState<Granularity>('daily')
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    fetch(`/api/reports/performance?granularity=${granularity}`)
      .then(async res => {
        const body = await res.json()
        if (!res.ok) throw new Error(body.error || 'Failed to load report')
        if (!cancelled) setReport(body)
      })
      .catch(e => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [granularity])

  const t = report?.totals
  const tiles = t ? [
    { label: 'Total calls', value: t.calls, sub: `${t.connected} connected · ${t.notReceived} not received · ${t.notInterested} not interested`, color: '#2563eb' },
    { label: 'Connect rate', value: rate(t.connectRate), sub: t.calls === 0 ? 'No calls in this period' : `${t.connected} of ${t.calls} calls`, color: '#059669' },
    { label: 'Meetings booked', value: t.meetingsBooked, sub: `${t.meetingsHeld} held`, color: '#7c3aed' },
    { label: 'Prospects converted', value: t.prospects, sub: `to ${report!.definitions.prospectStatuses.join(' / ')}`, color: '#d97706' },
    { label: 'Clients converted', value: t.clients, sub: `to ${report!.definitions.clientStatuses.join(' / ')}`, color: '#16a34a' },
    { label: 'Emails sent', value: t.emails, sub: 'bulk and individual', color: '#0891b2' }
  ] : []

  const undated = report ? report.snapshot.prospects.undated + report.snapshot.clients.undated : 0

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0 }}>📈 Performance</h1>
        <div style={{ display: 'flex', gap: '8px' }}>
          {RANGES.map(r => (
            <button
              key={r.value}
              onClick={() => setGranularity(r.value)}
              style={{
                padding: '8px 16px', borderRadius: '8px', fontSize: '14px', fontWeight: 600, cursor: 'pointer',
                border: '1px solid ' + (granularity === r.value ? '#2563eb' : '#d1d5db'),
                background: granularity === r.value ? '#2563eb' : 'white',
                color: granularity === r.value ? 'white' : '#374151'
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <p style={{ color: '#6b7280', fontSize: '13px', margin: '0 0 20px' }}>
        {RANGES.find(r => r.value === granularity)?.hint}, in IST. Every number is counted from the time the call, meeting, email or status change was logged in the CRM.
      </p>

      {error && <div style={{ padding: '12px 16px', background: '#fef2f2', color: '#b91c1c', borderRadius: '8px', marginBottom: '16px' }}>{error}</div>}
      {loading && !report && <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Loading…</div>}

      {report && (
        <div style={{ opacity: loading ? 0.5 : 1, transition: 'opacity 0.15s' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            {tiles.map(tile => (
              <div key={tile.label} style={{ background: 'white', border: '1px solid #e5e7eb', borderLeft: `4px solid ${tile.color}`, borderRadius: '8px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', color: '#6b7280', fontWeight: 600 }}>{tile.label}</div>
                <div style={{ fontSize: '28px', fontWeight: 700, color: tile.color, margin: '4px 0' }}>{tile.value}</div>
                <div style={{ fontSize: '12px', color: '#9ca3af' }}>{tile.sub}</div>
              </div>
            ))}
          </div>

          {undated > 0 && (
            <div style={{ padding: '12px 16px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', fontSize: '13px', color: '#92400e', marginBottom: '20px' }}>
              <strong>{undated} conversion{undated === 1 ? '' : 's'} without a date.</strong>{' '}
              {report.snapshot.prospects.current} contact{report.snapshot.prospects.current === 1 ? ' is' : 's are'} currently a prospect ({report.snapshot.prospects.undated} undated) and{' '}
              {report.snapshot.clients.current} a client ({report.snapshot.clients.undated} undated). Status changes were not timestamped before this dashboard, so these can't be placed in a day, week or month. Changes made from now on are dated automatically.
            </div>
          )}

          <div style={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', overflowX: 'auto', marginBottom: '20px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, padding: '14px 16px' }}>By {granularity === 'daily' ? 'day' : granularity === 'weekly' ? 'week' : 'month'}</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
              <thead>
                <tr>
                  <th style={{ ...head, ...left }}>Period</th>
                  <th style={head}>Calls</th>
                  <th style={head}>Connected</th>
                  <th style={head}>Connect rate</th>
                  <th style={head}>Meetings booked</th>
                  <th style={head}>Prospects</th>
                  <th style={head}>Clients</th>
                  <th style={head}>Emails</th>
                </tr>
              </thead>
              <tbody>
                {report.periods.map(p => (
                  <tr key={p.key}>
                    <td style={{ ...cell, ...left, fontWeight: 600 }}>{p.label}</td>
                    <td style={cell}>{p.calls}</td>
                    <td style={cell}>{p.connected}</td>
                    <td style={cell}>{rate(p.connectRate)}</td>
                    <td style={cell}>{p.meetingsBooked}</td>
                    <td style={cell}>{p.prospects}</td>
                    <td style={cell}>{p.clients}</td>
                    <td style={cell}>{p.emails}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', overflowX: 'auto' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, padding: '14px 16px' }}>By rep (same period)</h2>
            {report.reps.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '14px' }}>No activity logged in this period.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
                <thead>
                  <tr>
                    <th style={{ ...head, ...left }}>Rep</th>
                    <th style={head}>Calls</th>
                    <th style={head}>Connected</th>
                    <th style={head}>Connect rate</th>
                    <th style={head}>Meetings booked</th>
                    <th style={head}>Prospects</th>
                    <th style={head}>Clients</th>
                    <th style={head}>Emails</th>
                  </tr>
                </thead>
                <tbody>
                  {report.reps.map(r => (
                    <tr key={r.name}>
                      <td style={{ ...cell, ...left, fontWeight: 600 }}>{r.name}</td>
                      <td style={cell}>{r.calls}</td>
                      <td style={cell}>{r.connected}</td>
                      <td style={cell}>{rate(r.connectRate)}</td>
                      <td style={cell}>{r.meetingsBooked}</td>
                      <td style={cell}>{r.prospects}</td>
                      <td style={cell}>{r.clients}</td>
                      <td style={cell}>{r.emails}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
