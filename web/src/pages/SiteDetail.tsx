import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, Pencil, Play, Plus } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { patch, post } from '../api/client'
import { useIssueStats, useRuns, useSite } from '../api/hooks'
import type { Task } from '../api/types'
import { LineChart } from '../charts/charts'
import { useLaunch } from '../components/LaunchDrawer'
import { RunTable } from '../components/RunTable'
import { Empty, ErrorNote, Figure, Grade, Loading, Note, PageHead, Reliability, Section } from '../components/ui'
import { fmtDateTime, fmtDay, fmtPct, fmtUsdNum } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { Severity } from '../lib/verdict'

const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'tasks', label: 'Tasks' }, { id: 'runs', label: 'Runs' },
  { id: 'diagnostics', label: 'Diagnostics' }, { id: 'schedules', label: 'Schedules' },
]
/** Legacy French tab ids (old links) map onto the English ones. */
const LEGACY_TABS: Record<string, string> = { synthese: 'overview', taches: 'tasks', essais: 'runs', diagnostic: 'diagnostics', planifications: 'schedules' }
const TRAPS: Record<string, string> = {
  cookie_banner: 'Full-screen cookie banner, “✕” close button without a label',
  unlabeled_button: '“Add to cart”: icon with no text or role',
  custom_date_picker: 'Home-made calendar built from <div>s',
  fake_captcha: 'Anti-bot code before checkout',
}

function TaskList({ tasks, siteId }: { tasks: Task[]; siteId: number }) {
  const { open } = useLaunch()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const dup = useMutation({ mutationFn: (id: number) => post<Task>(`/tasks/${id}/duplicate`), onSuccess: (t) => { qc.invalidateQueries({ queryKey: ['site', siteId] }); navigate(`/tasks/${t.id}`) } })
  if (!tasks.length) return <Empty title="No tasks" action={<Link className="btn primary" to={`/tasks/new?site=${siteId}`}>Create a task</Link>}>A task describes what the agent must accomplish on this site: look up a price, add to cart, create an account…</Empty>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Task</th><th>Level</th><th className="num">Agents</th><th className="num">Runs / agent</th><th>Status</th><th /></tr></thead>
        <tbody>{tasks.map((t) => (
          <tr key={t.id}>
            <td><Link to={`/tasks/${t.id}`} style={{ fontWeight: 600, textDecoration: 'none' }}>{t.name}</Link>{t.importance === 2 && <span className="tag ink" style={{ marginLeft: 6 }}>critical</span>}<div className="url">{t.start_url}</div></td>
            <td>{t.safety_label}</td>
            <td className="num">{t.agent_ids.length}</td>
            <td className="num">{t.runs_per_agent}</td>
            <td>{t.problems?.length ? <span className="tag alert" title={t.problems.map((p) => p.message).join('\n')}>needs fixing</span> : <span className="tag">ready</span>}</td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button className="btn small" onClick={() => open({ siteId, taskIds: [t.id], agentIds: t.agent_ids })}><Play aria-hidden /> Launch</button>{' '}
              <Link className="icon-btn" to={`/tasks/${t.id}`} title="Edit"><Pencil aria-hidden /><span className="visually-hidden">Edit</span></Link>
              <button className="icon-btn" title="Duplicate" onClick={() => dup.mutate(t.id)}><Copy aria-hidden /><span className="visually-hidden">Duplicate</span></button>
            </td>
          </tr>))}
        </tbody>
      </table>
    </div>
  )
}

function Diagnostic({ siteId }: { siteId: number }) {
  const issues = useIssueStats({ days: 90, site_id: siteId })
  if (issues.isLoading) return <Loading />
  const kinds = issues.data?.kinds ?? []
  if (!kinds.length) return <Empty title="No issues found">Nothing got in the agents' way on the pages visited in the last 90 days.</Empty>
  return (
    <div style={{ display: 'grid', gap: 0, borderTop: '1px solid var(--rule)' }}>
      {kinds.map((k) => (
        <article key={k.kind} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0, 1fr) minmax(0, 1fr)', gap: 'var(--s5)', padding: 'var(--s4) 0', borderBottom: '1px solid var(--rule-2)' }}>
          <Severity value={k.severity} />
          <div><h3 style={{ fontSize: 'var(--fs-lg)' }}>{k.label}</h3><p className="soft" style={{ fontSize: 'var(--fs-sm)', marginTop: 4 }}>Seen in {k.runs} run{k.runs === 1 ? '' : 's'}</p>
            <ul style={{ margin: 'var(--s2) 0 0', paddingLeft: 18, fontSize: 'var(--fs-sm)' }}>
              {k.examples.slice(0, 4).map((e, i) => <li key={i}><code>{e.page}</code> · <code>{e.element}</code>{e.sample && <span className="muted"> “{e.sample}”</span>} · <Link to={`/runs/${e.run_id}`}>run</Link></li>)}
            </ul></div>
          <div><span className="label">How to fix</span><p style={{ marginTop: 4 }}>{k.advice}</p></div>
        </article>
      ))}
    </div>
  )
}

export default function SiteDetail() {
  const id = Number(useParams().id)
  const site = useSite(id)
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab') ?? 'overview'
  const tab = LEGACY_TABS[rawTab] ?? rawTab
  const runs = useRuns({ site_id: id, size: 50 }, tab === 'runs')
  const { open } = useLaunch()
  const { on } = usePresentation()
  const qc = useQueryClient()
  const traps = useMutation({
    mutationFn: (demo_traps: Record<string, boolean>) => patch(`/sites/${id}`, { demo_traps }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['site', id] }),
  })

  if (site.isLoading) return <Loading />
  if (site.error || !site.data) return <ErrorNote error={site.error ?? 'Site not found'} />
  const s = site.data
  const sc = s.score
  const tasks = s.tasks

  return (
    <>
      <PageHead
        back={<Link to="/sites" className="row soft" style={{ gap: 4, textDecoration: 'none' }}><ArrowLeft size={14} aria-hidden /> Sites</Link>}
        title={s.name}
        sub={<span className="row"><span className={s.kind === 'demo' ? '' : 'mono'}>{s.kind === 'demo' ? 'Local demo shop' : s.base_url}</span>
          <span className="tag">{s.kind === 'demo' ? 'demo' : s.ownership === 'tiers' ? 'third-party site' : 'owned site'}</span>{s.notes && <span className="soft">{s.notes}</span>}</span>}
        actions={<>
          <Link className="btn" to={`/tasks/new?site=${id}`}><Plus aria-hidden /> New task</Link>
          <button className="btn primary" disabled={!tasks.length} onClick={() => open({ siteId: id })}><Play aria-hidden /> Launch</button>
        </>} />

      <nav className="tabs" aria-label="Site sections">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}>{t.label}</button>)}
      </nav>

      {tab === 'overview' && (
        <>
          {sc ? (
            <div className="figures" style={{ ['--n' as string]: on ? 3 : 4 }}>
              <Figure label="Agent-readiness score" value={<span style={{ fontSize: '0.62em' }}><Grade grade={sc.grade} score={sc.score} /></span>} foot={sc.provisional ? 'Provisional: too many runs need review' : `Over 90 days · ${sc.tasks.length} task${sc.tasks.length === 1 ? '' : 's'}`} />
              <Figure label="Success rate" value={sc.rate === null ? '—' : Math.round(sc.rate)} unit={sc.rate === null ? undefined : '%'} foot={<><Reliability value={sc.reliability} n={sc.valid} /> {sc.ci_low !== null && `90% CI ${fmtPct(sc.ci_low)}–${fmtPct(sc.ci_high)}`}</>} />
              <Figure label="False successes" value={sc.false_success} foot="The agent thought it had finished; the judge proved otherwise" />
              {!on && <Figure label="Spend" value={fmtUsdNum(sc.cost)} unit="$" foot={`${sc.runs} run${sc.runs === 1 ? '' : 's'} · latest ${fmtDateTime(sc.last_run_at)}`} />}
            </div>
          ) : <Empty title="No score yet" action={tasks.length ? <button className="btn primary" onClick={() => open({ siteId: id })}>Launch a first run</button> : <Link className="btn primary" to={`/tasks/new?site=${id}`}>Create a task</Link>}>The score appears after the first finished run.</Empty>}

          {sc && sc.trend.length === 1 && (
            <Section title="Score trend"><p className="soft">Only one day of runs so far (score {Math.round(sc.trend[0].score)}). The chart will appear from the second day on.</p></Section>
          )}
          {sc && sc.trend.length > 1 && (
            <Section title="Score trend">
              <LineChart series={[{ key: 'score', label: 'Score', color: 'var(--ink)', points: sc.trend.map((p) => ({ x: p.date, y: p.score })) }]} xFmt={fmtDay} />
            </Section>
          )}

          {sc && (
            <Section title="Score by task">
              <table className="table">
                <thead><tr><th>Task</th><th>Score</th><th className="num">Success</th><th>Reliability</th><th>Signal</th></tr></thead>
                <tbody>{sc.tasks.map((t) => (
                  <tr key={t.task_id}><td><b>{t.task}</b>{t.importance === 2 && <span className="tag ink" style={{ marginLeft: 6 }}>critical ×2</span>}</td>
                    <td><Grade grade={t.grade} score={t.score} /></td><td className="num">{fmtPct(t.rate)}</td>
                    <td><Reliability value={t.reliability} n={t.valid} /></td>
                    <td>{t.regression ? <span className="tag alert">regression: {t.regression.message}</span> : t.to_review ? <span className="tag warn">{t.to_review} need{t.to_review === 1 ? 's' : ''} review</span> : null}</td></tr>))}
                </tbody>
              </table>
            </Section>
          )}

          {s.kind === 'demo' && s.demo_traps && (
            <Section title="Shop traps" aside={<Link to="/before-after">See before / after</Link>}>
              <div className="choice-list">
                {Object.entries(TRAPS).map(([k, label]) => (
                  <label key={k} className="choice">
                    <input type="checkbox" checked={!!s.demo_traps?.[k]} onChange={(e) => traps.mutate({ ...s.demo_traps!, [k]: e.target.checked })} />
                    <span><b>{label}</b></span><span className="tag">{s.demo_traps?.[k] ? 'on' : 'removed'}</span>
                  </label>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--s2)' }}>Runs already launched keep the traps that were active when they were launched.</p>
            </Section>
          )}
        </>
      )}

      {tab === 'tasks' && <TaskList tasks={tasks} siteId={id} />}
      {tab === 'runs' && (runs.data?.items.length ? <RunTable runs={runs.data.items} showSite={false} /> : <Empty title="No runs on this site" />)}
      {tab === 'diagnostics' && <Diagnostic siteId={id} />}
      {tab === 'schedules' && (
        <>
          {s.schedules?.length ? (
            <table className="table">
              <thead><tr><th>Schedule</th><th>Frequency</th><th>Next pass</th><th>Last status</th></tr></thead>
              <tbody>{s.schedules.map((p) => <tr key={p.id}><td><b>{p.name}</b></td><td>{p.description || p.cron}</td><td>{p.enabled ? fmtDateTime(p.next_run_at) : 'paused'}</td><td className="muted">{p.last_fire_status || '—'}</td></tr>)}</tbody>
            </table>
          ) : <Empty title="No schedules" action={<Link className="btn" to={`/schedules?new=1&site=${id}`}>Schedule this site's tasks</Link>}>Set up a regular pass to catch regressions after a release.</Empty>}
          {(s.schedules?.length ?? 0) > 0 && <div style={{ marginTop: 'var(--s4)' }}><Note><Link to="/schedules">Manage schedules</Link></Note></div>}
        </>
      )}
    </>
  )
}
