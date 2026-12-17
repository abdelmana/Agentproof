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
  { to: '/', label: 'Today', end: true },
  { to: '/sites', label: 'Sites' },
  { to: '/runs', label: 'Runs' },
  { to: '/analytics', label: 'Analytics' },
  { to: '/compare', label: 'Compare agents' },
  { to: '/before-after', label: 'Before / after' },
  { to: '/schedules', label: 'Schedules' },
  { to: '/agents', label: 'Agents' },
  { to: '/settings', label: 'Settings' },
]

function BudgetMeter() {
  const q = useQueue()
  const b = q.data?.budget
  if (!b) return null
  const ratio = b.daily_budget ? b.today / b.daily_budget : 0
  return (
    <div className="meter hide-in-presentation">
      <div className="meter-head"><span>Spent today</span><span className="num">{fmtUsd(b.today)} / {fmtUsd(b.daily_budget, 0)}</span></div>
      <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={b.daily_budget} aria-valuenow={b.today} aria-label="Daily budget">
        <div className={`meter-fill ${ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : ''}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Month: {fmtUsd(b.month)} / {fmtUsd(b.monthly_budget, 0)}</div>
    </div>
  )
}

/** Live strip: the running run, a step counter in tabular figures and a thin progress rule. */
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
        <Link to={`/runs/${running.id}`} className="row" style={{ gap: 10, minWidth: 0, textDecoration: 'none' }}>
          <span className="live-dot" aria-hidden />
          <span style={{ fontWeight: 600, color: 'var(--ink)' }}>Running</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{running.site} · {running.task} · {running.agent}</span>
          <span className="num" style={{ color: 'var(--ink)', fontWeight: 600 }} aria-live="polite">step {String(running.n_steps).padStart(2, '0')}/{max}</span>
          <span style={{ width: 80, height: 2, background: 'var(--rule-2)', position: 'relative', flex: 'none' }} aria-hidden>
            <span style={{ position: 'absolute', inset: 0, background: 'var(--ink)', transformOrigin: 'left', transform: `scaleX(${Math.min(1, running.n_steps / max)})`, transition: 'transform 600ms var(--ease-out)' }} />
          </span>
        </Link>
      ) : (
        <span>{q.data?.paused ? 'Queue paused' : q.data?.pause_reason || 'No run in progress'}</span>
      )}
      {queued > 0 && <span className="tag">{queued} queued</span>}
      {(running || queued > 0 || q.data?.paused) && (
        <button className="icon-btn hide-in-presentation" title={q.data?.paused ? 'Resume the queue' : 'Pause the queue'} onClick={() => toggle.mutate()}>
          {q.data?.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          <span className="visually-hidden">{q.data?.paused ? 'Resume the queue' : 'Pause the queue'}</span>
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
        <Link to="/" className="wordmark" aria-label="Agentproof, home">
          <b>Agentproof</b>
          <span>crash-test for AI agents</span>
        </Link>
        <nav className="nav" aria-label="Main navigation">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
        </nav>
        <div className="rail-foot">
          <BudgetMeter />
          <button className={`btn small ${on ? 'primary' : ''}`} onClick={toggle} aria-pressed={on} style={{ justifyContent: 'space-between' }}>
            <span className="row" style={{ gap: 6 }}><Presentation aria-hidden /> Presentation</span><span className="kbd">P</span>
          </button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <LiveStrip />
          <button className="btn primary" onClick={() => open()}>Launch a run <span className="kbd">N</span></button>
        </div>
        <main className="page" id="contenu">{children}</main>
      </div>
    </div>
  )
}
