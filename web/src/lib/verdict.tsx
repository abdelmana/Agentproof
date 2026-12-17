// One fixed color and icon per verdict, everywhere. Never color alone: always icon + label.
import {
  Ban, Check, Clock, Hourglass, OctagonX, ShieldAlert, Theater, TriangleAlert, CircleHelp, Wrench, type LucideIcon,
} from 'lucide-react'

import type { RunStatus, VerdictCode } from '../api/types'

export type VerdictFamily = 'ok' | 'review' | 'fake' | 'blocked' | 'limit' | 'error' | 'cancel'

interface Meta { label: string; family: VerdictFamily; icon: LucideIcon; short: string }

export const VERDICT_META: Record<string, Meta> = {
  reussi: { label: 'Success', short: 'Success', family: 'ok', icon: Check },
  bloque_captcha: { label: 'Blocked: CAPTCHA', short: 'CAPTCHA', family: 'blocked', icon: ShieldAlert },
  bloque_element: { label: 'Blocked: element not found', short: 'Element not found', family: 'blocked', icon: OctagonX },
  bloque_page: { label: 'Blocked: page blocked', short: 'Page blocked', family: 'blocked', icon: OctagonX },
  bloque_info: { label: 'Blocked: missing information', short: 'Missing information', family: 'blocked', icon: OctagonX },
  bloque_autre: { label: 'Blocked: other', short: 'Other', family: 'blocked', icon: OctagonX },
  echec_revu: { label: 'Failed (human review)', short: 'Failed (reviewed)', family: 'blocked', icon: OctagonX },
  fausse_reussite: { label: 'False success', short: 'False success', family: 'fake', icon: Theater },
  a_verifier: { label: 'Needs review', short: 'Needs review', family: 'review', icon: CircleHelp },
  limite_etapes: { label: 'Step limit reached', short: 'Step limit reached', family: 'limit', icon: Hourglass },
  erreur_technique: { label: 'Technical error', short: 'Technical error', family: 'error', icon: Wrench },
  annule: { label: 'Cancelled', short: 'Cancelled', family: 'cancel', icon: Ban },
}

export const FAMILY_COLOR: Record<VerdictFamily, string> = {
  ok: 'var(--v-ok)', review: 'var(--v-review)', fake: 'var(--v-fake)', blocked: 'var(--v-blocked)',
  limit: 'var(--v-limit)', error: 'var(--v-error)', cancel: 'var(--v-cancel)',
}

/** Validated stacking order (color-blindness checked): success, needs review, false success, blocked, limit, error. */
export const STACK_ORDER: { family: VerdictFamily; label: string; codes: string[] }[] = [
  { family: 'ok', label: 'Success', codes: ['reussi'] },
  { family: 'review', label: 'Needs review', codes: ['a_verifier'] },
  { family: 'fake', label: 'False success', codes: ['fausse_reussite'] },
  { family: 'blocked', label: 'Blocked', codes: ['bloque_captcha', 'bloque_element', 'bloque_page', 'bloque_info', 'bloque_autre', 'echec_revu'] },
  { family: 'limit', label: 'Step limit reached', codes: ['limite_etapes'] },
  { family: 'error', label: 'Technical error', codes: ['erreur_technique'] },
]

export const verdictMeta = (code?: string | null): Meta | null => (code ? VERDICT_META[code] ?? null : null)

export function VerdictMark({ code, status, size, label }: { code?: VerdictCode | string; status?: RunStatus; size?: 'lg'; label?: string }) {
  if (status === 'queued') {
    return <span className={`verdict ${size ?? ''}`}><span className="glyph" style={{ background: 'var(--ink-3)' }}><Clock aria-hidden /></span>Queued</span>
  }
  if (status === 'running') {
    return <span className={`verdict ${size ?? ''}`}><span className="live-dot" aria-hidden />Running</span>
  }
  const meta = verdictMeta(code)
  if (!meta) {
    return <span className={`verdict ${size ?? ''}`}><span className="glyph" style={{ background: 'var(--ink-3)' }}><TriangleAlert aria-hidden /></span>{label ?? 'Unknown'}</span>
  }
  const Icon = meta.icon
  return (
    <span className={`verdict ${size ?? ''}`}>
      <span className="glyph" style={{ background: FAMILY_COLOR[meta.family] }}><Icon aria-hidden /></span>
      {label ?? meta.label}
    </span>
  )
}

/** Client-side verdict label (English) by code, falling back to the server-provided label. */
export const verdictLabel = (code?: string | null, serverLabel?: string | null): string =>
  verdictMeta(code)?.label ?? serverLabel ?? code ?? ''

/** Severity codes are stored in French in the DB ("bloquant" / "élevé" / "moyen"); only the display is translated. */
export const SEVERITY_LABEL: Record<string, string> = { bloquant: 'Blocking', 'élevé': 'High', moyen: 'Medium' }
export const severityLabel = (value: string) => SEVERITY_LABEL[value] ?? value

export const SEVERITY_CLASS: Record<string, string> = { bloquant: 'bloquant', 'élevé': 'eleve', moyen: 'moyen' }
export function Severity({ value }: { value: string }) {
  return <span className={`sev ${SEVERITY_CLASS[value] ?? 'moyen'}`}><span className="dot" aria-hidden />{severityLabel(value)}</span>
}
