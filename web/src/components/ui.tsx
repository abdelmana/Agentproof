import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

import type { Agent } from '../api/types'
import { usePresentation } from '../lib/presentation'

export function PageHead({ title, sub, actions, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {back && <div className="row" style={{ marginBottom: 'var(--s4)', fontSize: 'var(--fs-sm)' }}>{back}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  )
}

export function Section({ title, idx, aside, children, id }: { title: ReactNode; idx?: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="section" id={id}>
      <div className="section-head">
        <h2>{idx && <span className="idx">{idx}</span>}{title}</h2>
        {aside && <div className="aside">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

export function Figure({ label, value, unit, foot, textual }: { label: ReactNode; value: ReactNode; unit?: ReactNode; foot?: ReactNode; textual?: boolean }) {
  return (
    <div className="figure">
      <div className="f-label">{label}</div>
      <div className={`f-value ${textual ? 'text' : ''}`}>{value}{unit && <small>{unit}</small>}</div>
      {foot && <div className="f-foot">{foot}</div>}
    </div>
  )
}

export function Note({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'alert' | 'ink'; children: ReactNode }) {
  const Icon = kind === 'alert' ? CircleAlert : kind === 'warn' ? TriangleAlert : Info
  return <div className={`note ${kind}`} role={kind === 'alert' ? 'alert' : undefined}><Icon aria-hidden /><div>{children}</div></div>
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return <div className="loading" aria-live="polite">{label}</div>
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  return <Note kind="alert">{error instanceof Error ? error.message : String(error)}</Note>
}

/** Plaque d'agent : nom fixe, perception, modèle — réutilisée partout. */
export function AgentPlate({ agent, inline, stacked }: { agent: Pick<Agent, 'name' | 'model_id'> & { perception?: string; provider?: string }; inline?: boolean; stacked?: boolean }) {
  const { on } = usePresentation()
  return (
    <span className={`plate ${inline ? 'inline' : ''} ${stacked ? 'stacked' : ''}`} title={agent.model_id}>
      <b>{agent.name}</b>
      {!inline && <span>{on ? agent.perception : [agent.perception, agent.provider, agent.model_id.replace(/^(eu|us|apac|global)\./, '')].filter(Boolean).join(' · ')}</span>}
    </span>
  )
}

export function Drawer({ open, onClose, title, children, footer, labelledBy = 'drawer-title' }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; labelledBy?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="drawer" aria-labelledby={labelledBy} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {open && (
        <div className="drawer-inner">
          <div className="drawer-head">
            <h2 id={labelledBy}>{title}</h2>
            <button className="btn ghost small" onClick={onClose}>Fermer <span className="kbd">Échap</span></button>
          </div>
          <div className="drawer-body">{children}</div>
          {footer && <div className="drawer-foot">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}

export function Reliability({ value, n }: { value?: string | null; n: number }) {
  if (!value) return null
  const label = value === 'indicatif' ? 'indicatif' : value === 'fiable' ? 'fiable' : 'publiable'
  return <span className={`tag ${value === 'publiable' ? 'ink' : ''}`} title={`${n} essai(s) valide(s)`}>n = {n} · {label}</span>
}

/** Note A–E dans un carré dont la taille suit le texte environnant (tableau ou grand chiffre). */
export function Grade({ grade, score }: { grade?: string | null; score?: number | null }) {
  if (!grade || score === null || score === undefined) return <span className="muted">—</span>
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4em' }}>
      <span style={{ display: 'inline-grid', placeItems: 'center', width: '1.7em', height: '1.7em', border: '1.5px solid var(--ink)', fontWeight: 750, fontStretch: '80%', lineHeight: 1 }}>
        <span style={{ fontSize: '1.05em' }}>{grade}</span>
      </span>
      <span className="num" style={{ fontWeight: 600 }}>{Math.round(score)}</span>
    </span>
  )
}
