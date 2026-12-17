import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pause, Play, Presentation } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { post } from '../api/client'
import { useQueue } from '../api/hooks'
import { fmtUsd } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { useLaunch } from './LaunchDrawer'

const NAV = [
  { to: '/', label: "Aujourd'hui", end: true },
  { to: '/sites', label: 'Sites' },
  { to: '/essais', label: 'Essais' },
  { to: '/analyses', label: 'Analyses' },
  { to: '/comparer', label: 'Comparer les agents' },
  { to: '/avant-apres', label: 'Avant / après' },
  { to: '/planifications', label: 'Planifications' },
  { to: '/agents', label: 'Agents' },
  { to: '/reglages', label: 'Réglages' },
]

function BudgetMeter() {
  const q = useQueue()
  const b = q.data?.budget
  if (!b) return null
  const ratio = b.daily_budget ? b.today / b.daily_budget : 0
  return (
    <div className="meter hide-in-presentation">
      <div className="meter-head"><span>Dépense du jour</span><span className="num">{fmtUsd(b.today)} / {fmtUsd(b.daily_budget, 0)}</span></div>
      <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={b.daily_budget} aria-valuenow={b.today} aria-label="Budget du jour">
        <div className={`meter-fill ${ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : ''}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Mois : {fmtUsd(b.month)} / {fmtUsd(b.monthly_budget, 0)}</div>
    </div>
  )
}

/** Bandeau vivant : l'essai en cours, compteur d'étapes en chiffres tabulaires et un filet de progression. */
function LiveStrip() {
  const q = useQueue()
  const qc = useQueryClient()
  const toggle = useMutation({
    mutationFn: () => post(q.data?.paused ? '/queue/resume' : '/queue/pause'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue'] }),
  })
  const running = q.data?.running[0]
  const queued = q.data?.queued_total ?? 0
  const max = running?.max_steps ?? 25
  return (
    <div className="crumbs" style={{ minWidth: 0 }}>
      {running ? (
        <Link to={`/essais/${running.id}`} className="row" style={{ gap: 10, minWidth: 0, textDecoration: 'none' }}>
          <span className="live-dot" aria-hidden />
          <span style={{ fontWeight: 600, color: 'var(--ink)' }}>En cours</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{running.site} · {running.task} · {running.agent}</span>
          <span className="num" style={{ color: 'var(--ink)', fontWeight: 600 }} aria-live="polite">étape {String(running.n_steps).padStart(2, '0')}/{max}</span>
          <span style={{ width: 80, height: 2, background: 'var(--rule-2)', position: 'relative', flex: 'none' }} aria-hidden>
            <span style={{ position: 'absolute', inset: 0, background: 'var(--ink)', transformOrigin: 'left', transform: `scaleX(${Math.min(1, running.n_steps / max)})`, transition: 'transform 600ms var(--ease-out)' }} />
          </span>
        </Link>
      ) : (
        <span>{q.data?.paused ? 'File en pause' : q.data?.pause_reason || 'Aucun essai en cours'}</span>
      )}
      {queued > 0 && <span className="tag">{queued} en file</span>}
      {(running || queued > 0 || q.data?.paused) && (
        <button className="icon-btn hide-in-presentation" title={q.data?.paused ? 'Reprendre la file' : 'Mettre la file en pause'} onClick={() => toggle.mutate()}>
          {q.data?.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          <span className="visually-hidden">{q.data?.paused ? 'Reprendre la file' : 'Mettre la file en pause'}</span>
        </button>
      )}
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { on, toggle } = usePresentation()
  const { open } = useLaunch()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'p' || e.key === 'P') { e.preventDefault(); toggle() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
  return (
    <div className="shell">
      <aside className="rail">
        <Link to="/" className="wordmark" aria-label="Agentproof, accueil">
          <b>Agentproof</b>
          <span>crash-test d'agents IA</span>
        </Link>
        <nav className="nav" aria-label="Navigation principale">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
        </nav>
        <div className="rail-foot">
          <BudgetMeter />
          <button className={`btn small ${on ? 'primary' : ''}`} onClick={toggle} aria-pressed={on} style={{ justifyContent: 'space-between' }}>
            <span className="row" style={{ gap: 6 }}><Presentation aria-hidden /> Présentation</span><span className="kbd">P</span>
          </button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <LiveStrip />
          <button className="btn primary" onClick={() => open()}>Lancer un essai <span className="kbd">N</span></button>
        </div>
        <main className="page" id="contenu">{children}</main>
      </div>
    </div>
  )
}
