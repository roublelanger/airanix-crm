import crypto from 'crypto'

function secret() {
  const s = process.env.CRON_SECRET || process.env.JWT_SECRET
  if (!s) throw new Error('CRON_SECRET or JWT_SECRET is required to sign tracking links')
  return s
}

// Signed so /api/track/click can't be abused as an open redirect to arbitrary sites.
export function signUrl(url: string) {
  return crypto.createHmac('sha256', secret()).update(url).digest('hex').slice(0, 32)
}

export function verifyUrl(url: string, sig: string) {
  const expected = signUrl(url)
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
}

// Wraps bare http(s) URLs in the body with signed click-tracking links, and
// appends the open-tracking pixel.
export function addTracking(html: string, sendId: string, origin: string) {
  const tracked = html.replace(/(?<!["'=>])\bhttps?:\/\/[^\s<"']+/g, (url) => {
    const trackUrl = `${origin}/api/track/click/${sendId}?u=${encodeURIComponent(url)}&s=${signUrl(url)}`
    return `<a href="${trackUrl}">${url}</a>`
  })
  return `${tracked}<img src="${origin}/api/track/open/${sendId}.gif" width="1" height="1" alt="" style="display:none" />`
}
