// en-US formatting: dates (Europe/Paris time zone), amounts, percentages, durations.

const LOCALE = 'en-US'
const TZ = 'Europe/Paris'
const dateFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, day: 'numeric', month: 'short' })
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const fullFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
const timeFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', day: 'numeric', month: 'short' })

export const fmtDate = (iso?: string | null) => (iso ? dateFmt.format(new Date(iso)) : '—')
export const fmtDateTime = (iso?: string | null) => (iso ? dateTimeFmt.format(new Date(iso)) : '—')
export const fmtFull = (iso?: string | null) => (iso ? fullFmt.format(new Date(iso)) : '—')
export const fmtTime = (iso?: string | null) => (iso ? timeFmt.format(new Date(iso)) : '—')
/** "2026-12-17" (local day already computed server-side) */
export const fmtDay = (day: string) => dayFmt.format(new Date(`${day}T00:00:00Z`))

export function fmtAgo(iso?: string | null): string {
  if (!iso) return '—'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

/** Number only, no currency sign (for "big number + small $ unit" displays). */
export const fmtUsdNum = (v?: number | null, digits = 2) =>
  v === null || v === undefined ? '—' : v.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const fmtUsd = (v?: number | null, digits = 2) =>
  v === null || v === undefined ? '—' : `${v < 0 ? '-' : ''}$${fmtUsdNum(Math.abs(v), digits)}`

export const fmtPct = (v?: number | null, digits = 0) =>
  v === null || v === undefined ? '—' : `${v.toLocaleString(LOCALE, { maximumFractionDigits: digits })}%`

export const fmtInt = (v?: number | null) => (v === null || v === undefined ? '—' : v.toLocaleString(LOCALE))

export function fmtDuration(s?: number | null): string {
  if (s === null || s === undefined) return '—'
  if (s < 60) return `${Math.round(s)} s`
  const m = Math.floor(s / 60)
  return `${m} min ${String(Math.round(s % 60)).padStart(2, '0')} s`
}

export function compact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}M`
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}k`
  return n.toLocaleString(LOCALE)
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** English plural: 1 run, 0 runs, 2 runs. */
export const plural = (n: number, one: string, many: string) => `${fmtInt(n)} ${n === 1 ? one : many}`

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, '') } catch { return url }
}
