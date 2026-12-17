// Une couleur et une icône fixes par verdict, partout. Jamais la couleur seule : toujours icône + libellé.
import {
  Ban, Check, Clock, Hourglass, OctagonX, ShieldAlert, Theater, TriangleAlert, CircleHelp, Wrench, type LucideIcon,
} from 'lucide-react'

import type { RunStatus, VerdictCode } from '../api/types'

export type VerdictFamily = 'ok' | 'review' | 'fake' | 'blocked' | 'limit' | 'error' | 'cancel'

interface Meta { label: string; family: VerdictFamily; icon: LucideIcon; short: string }

export const VERDICT_META: Record<string, Meta> = {
  reussi: { label: 'Réussi', short: 'Réussi', family: 'ok', icon: Check },
  bloque_captcha: { label: 'Bloqué : CAPTCHA', short: 'CAPTCHA', family: 'blocked', icon: ShieldAlert },
  bloque_element: { label: 'Bloqué : élément introuvable', short: 'Élément introuvable', family: 'blocked', icon: OctagonX },
  bloque_page: { label: 'Bloqué : page bloquée', short: 'Page bloquée', family: 'blocked', icon: OctagonX },
  bloque_info: { label: 'Bloqué : information manquante', short: 'Information manquante', family: 'blocked', icon: OctagonX },
  bloque_autre: { label: 'Bloqué : autre', short: 'Bloqué (autre)', family: 'blocked', icon: OctagonX },
  echec_revu: { label: 'Échec (revue humaine)', short: 'Échec revu', family: 'blocked', icon: OctagonX },
  fausse_reussite: { label: 'Fausse réussite', short: 'Fausse réussite', family: 'fake', icon: Theater },
  a_verifier: { label: 'À vérifier', short: 'À vérifier', family: 'review', icon: CircleHelp },
  limite_etapes: { label: "Limite d'étapes", short: "Limite d'étapes", family: 'limit', icon: Hourglass },
  erreur_technique: { label: 'Erreur technique', short: 'Erreur technique', family: 'error', icon: Wrench },
  annule: { label: 'Annulé', short: 'Annulé', family: 'cancel', icon: Ban },
}

export const FAMILY_COLOR: Record<VerdictFamily, string> = {
  ok: 'var(--v-ok)', review: 'var(--v-review)', fake: 'var(--v-fake)', blocked: 'var(--v-blocked)',
  limit: 'var(--v-limit)', error: 'var(--v-error)', cancel: 'var(--v-cancel)',
}

/** Ordre d'empilement validé (contrôle daltonisme) : réussi, à vérifier, fausse réussite, bloqué, limite, erreur. */
export const STACK_ORDER: { family: VerdictFamily; label: string; codes: string[] }[] = [
  { family: 'ok', label: 'Réussi', codes: ['reussi'] },
  { family: 'review', label: 'À vérifier', codes: ['a_verifier'] },
  { family: 'fake', label: 'Fausse réussite', codes: ['fausse_reussite'] },
  { family: 'blocked', label: 'Bloqué', codes: ['bloque_captcha', 'bloque_element', 'bloque_page', 'bloque_info', 'bloque_autre', 'echec_revu'] },
  { family: 'limit', label: "Limite d'étapes", codes: ['limite_etapes'] },
  { family: 'error', label: 'Erreur technique', codes: ['erreur_technique'] },
]

export const verdictMeta = (code?: string | null): Meta | null => (code ? VERDICT_META[code] ?? null : null)

export function VerdictMark({ code, status, size, label }: { code?: VerdictCode | string; status?: RunStatus; size?: 'lg'; label?: string }) {
  if (status === 'queued') {
    return <span className={`verdict ${size ?? ''}`}><span className="glyph" style={{ background: 'var(--ink-3)' }}><Clock aria-hidden /></span>En file</span>
  }
  if (status === 'running') {
    return <span className={`verdict ${size ?? ''}`}><span className="live-dot" aria-hidden />En cours</span>
  }
  const meta = verdictMeta(code)
  if (!meta) {
    return <span className={`verdict ${size ?? ''}`}><span className="glyph" style={{ background: 'var(--ink-3)' }}><TriangleAlert aria-hidden /></span>{label ?? 'Inconnu'}</span>
  }
  const Icon = meta.icon
  return (
    <span className={`verdict ${size ?? ''}`}>
      <span className="glyph" style={{ background: FAMILY_COLOR[meta.family] }}><Icon aria-hidden /></span>
      {label ?? meta.label}
    </span>
  )
}

export const SEVERITY_CLASS: Record<string, string> = { bloquant: 'bloquant', 'élevé': 'eleve', moyen: 'moyen' }
export function Severity({ value }: { value: string }) {
  return <span className={`sev ${SEVERITY_CLASS[value] ?? 'moyen'}`}><span className="dot" aria-hidden />{value}</span>
}
