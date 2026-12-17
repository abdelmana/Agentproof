// Formatage à la française : dates (Europe/Paris), montants, pourcentages, durées.

const TZ = 'Europe/Paris'
const dateFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'short' })
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fullFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' })

export const fmtDate = (iso?: string | null) => (iso ? dateFmt.format(new Date(iso)) : '—')
export const fmtDateTime = (iso?: string | null) => (iso ? dateTimeFmt.format(new Date(iso)) : '—')
export const fmtFull = (iso?: string | null) => (iso ? fullFmt.format(new Date(iso)) : '—')
export const fmtTime = (iso?: string | null) => (iso ? timeFmt.format(new Date(iso)) : '—')
/** "2026-12-17" (jour local déjà calculé côté serveur) */
export const fmtDay = (day: string) => dayFmt.format(new Date(`${day}T00:00:00Z`))

export function fmtAgo(iso?: string | null): string {
  if (!iso) return '—'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 45) return "à l'instant"
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`
  return `il y a ${Math.round(s / 86400)} j`
}

export const fmtUsd = (v?: number | null, digits = 2) =>
  v === null || v === undefined ? '—' : `${v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`

export const fmtPct = (v?: number | null, digits = 0) =>
  v === null || v === undefined ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: digits })} %`

export const fmtInt = (v?: number | null) => (v === null || v === undefined ? '—' : v.toLocaleString('fr-FR'))

export function fmtDuration(s?: number | null): string {
  if (s === null || s === undefined) return '—'
  if (s < 60) return `${Math.round(s)} s`
  const m = Math.floor(s / 60)
  return `${m} min ${String(Math.round(s % 60)).padStart(2, '0')} s`
}

export function compact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k`
  return n.toLocaleString('fr-FR')
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const plural = (n: number, one: string, many: string) => `${fmtInt(n)} ${n > 1 ? many : one}`

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, '') } catch { return url }
}
