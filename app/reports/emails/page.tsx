'use client'

import { useState, useEffect } from 'react'

interface EmailSend {
  id: string
  contact_id: string | null
  contact_name: string | null
  company: string | null
  recipient_email: string
  subject: string | null
  sent_by_name: string | null
  sent_at: string
  opened_at: string | null
  open_count: number
  clicked_at: string | null
  click_count: number
  replied_at: string | null
  bounced_at: string | null
}

function statusOf(s: EmailSend) {
  if (s.bounced_at) return { label: 'Bounced', color: '#dc2626' }
  if (s.replied_at) return { label: 'Replied', color: '#059669' }
  if (s.clicked_at) return { label: 'Clicked', color: '#7c3aed' }
  if (s.opened_at) return { label: 'Opened', color: '#2563eb' }
  return { label: 'Sent', color: '#6b7280' }
}

const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '-'

const pct = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : '0%')

export default function EmailReportPage() {
  const [rows, setRows] = useState<EmailSend[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    try {
      const res = await fetch('/api/email-tracking')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load')
      setRows(data)
      setError('')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // Check the inbox for replies/bounces, then refresh the numbers.
    fetch('/api/email-tracking/sync').then(load).catch(() => {})
  }, [])

  const total = rows.length
  const stat = (n: number) => ({ n, p: pct(n, total) })
  const opened = stat(rows.filter((r) => r.opened_at).length)
  const clicked = stat(rows.filter((r) => r.clicked_at).length)
  const replied = stat(rows.filter((r) => r.replied_at).length)
  const bounced = stat(rows.filter((r) => r.bounced_at).length)

  const tiles = [
    { label: 'Sent', value: String(total), sub: '', color: '#111827' },
    { label: 'Opened*', value: String(opened.n), sub: opened.p, color: '#2563eb' },
    { label: 'Clicked', value: String(clicked.n), sub: clicked.p, color: '#7c3aed' },
    { label: 'Replied', value: String(replied.n), sub: replied.p, color: '#059669' },
    { label: 'Bounced', value: String(bounced.n), sub: bounced.p, color: '#dc2626' }
  ]

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111827', margin: '0 0 8px 0' }}>✉️ Email Tracking</h1>
      <p style={{ fontSize: '14px', color: '#6b7280', margin: '0 0 24px 0' }}>
        What happened to emails sent from the CRM (latest 500)
      </p>

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px' }}>
          {error} - if this says the table does not exist, run DATABASE_SCHEMA_EMAIL_TRACKING.sql in Supabase.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '24px' }}>
        {tiles.map((t) => (
          <div key={t.label} style={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '12px', padding: '16px 20px' }}>
            <p style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', margin: '0 0 6px 0' }}>{t.label}</p>
            <p style={{ fontSize: '28px', fontWeight: 800, color: t.color, margin: 0 }}>
              {t.value} <span style={{ fontSize: '13px', fontWeight: 600, color: '#9ca3af' }}>{t.sub}</span>
            </p>
          </div>
        ))}
      </div>

      {loading ? (
        <p style={{ textAlign: 'center', color: '#6b7280', padding: '40px' }}>Loading...</p>
      ) : rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', background: '#f9fafb', borderRadius: '12px', border: '1px solid #e5e7eb' }}>
          <p style={{ fontSize: '15px', fontWeight: 600, color: '#111827', margin: 0 }}>No tracked emails yet</p>
          <p style={{ fontSize: '13px', color: '#6b7280', margin: '6px 0 0 0' }}>Emails sent from Contacts after tracking was enabled will appear here.</p>
        </div>
      ) : (
        <div style={{ overflowX: 'auto', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead style={{ background: '#f9fafb', borderBottom: '2px solid #e5e7eb' }}>
              <tr>
                {['Contact', 'Subject', 'Sent by', 'Sent', 'Status', 'Opens', 'Clicks', 'Replied'].map((h) => (
                  <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 600, color: '#374151', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = statusOf(r)
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                    <td style={{ padding: '10px 14px' }}>
                      {r.contact_id ? (
                        <a href={`/contacts/${r.contact_id}`} style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}>{r.contact_name || r.recipient_email}</a>
                      ) : (
                        <span style={{ fontWeight: 600 }}>{r.recipient_email}</span>
                      )}
                      <div style={{ fontSize: '12px', color: '#6b7280' }}>{r.company || r.recipient_email}</div>
                    </td>
                    <td style={{ padding: '10px 14px', color: '#374151', maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.subject || ''}>{r.subject || '-'}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{r.sent_by_name || '-'}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280', whiteSpace: 'nowrap' }}>{fmt(r.sent_at)}</td>
                    <td style={{ padding: '10px 14px' }}><span style={{ color: st.color, fontWeight: 700 }}>{st.label}</span></td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{r.open_count || '-'}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{r.click_count || '-'}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280', whiteSpace: 'nowrap' }}>{fmt(r.replied_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <p style={{ fontSize: '12px', color: '#9ca3af', marginTop: '16px' }}>
        *Opens are approximate: Apple Mail pre-loads images (counts as opened even if unread) and some clients block them (read but not counted).
        Clicks, replies and bounces are reliable. Replies and bounces are detected from the inbox, so they can lag by a few minutes.
      </p>
    </div>
  )
}
