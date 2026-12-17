import { ArrowRight, CalendarClock, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useOverview, useQueue, useRun, useRuns, useSchedules, useScores, useSites, useTasks } from '../api/hooks'
import type { RunSummary } from '../api/types'
import { useLaunch } from '../components/LaunchDrawer'
import { RunTable } from '../components/RunTable'
import { AgentPlate, Empty, Figure, Loading, Note, PageHead, Section } from '../components/ui'
import { capitalize, fmtDateTime, fmtFull, fmtPct, fmtUsd, fmtUsdNum } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { verdictMeta } from '../lib/verdict'

/** Old runs stored French tool names. */
const ACTION_LABELS: Record<string, string> = {
  cliquer: 'click', saisir: 'type', choisir_option: 'select_option', defiler: 'scroll', attendre: 'wait',
  page_precedente: 'go_back', terminer: 'finish', abandonner: 'give_up',
}

function RunningNow({ run }: { run: RunSummary }) {
  const detail = useRun(run.id)
  const last = detail.data?.steps[detail.data.steps.length - 1]
  const max = run.max_steps ?? 25
  const { on, mask } = usePresentation()
  return (
    <Link to={`/runs/${run.id}`} style={{ textDecoration: 'none', display: 'grid', gridTemplateColumns: 'minmax(0, 320px) minmax(0, 1fr)', gap: 'var(--s5)', alignItems: 'start' }}>
      <div className={run.site_kind === 'demo' ? '' : 'third-media'} style={{ aspectRatio: '16 / 10', background: 'var(--paper-2)', border: '1px solid var(--rule-2)', overflow: 'hidden' }}>
        {last?.screenshot
          ? <img src={last.screenshot} alt={`Step ${last.n} of the running run`} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
          : <div className="muted" style={{ height: '100%', display: 'grid', placeItems: 'center', fontSize: 'var(--fs-sm)' }}>Opening the browser…</div>}
      </div>
      <div style={{ display: 'grid', gap: 'var(--s3)' }}>
        <div className="row" style={{ gap: 10 }}><span className="live-dot" aria-hidden /><b>{run.site}</b><span className="muted">·</span><span>{run.task}</span></div>
        <div style={{ fontSize: 'var(--fs-4xl)', lineHeight: 0.9, fontWeight: 650, fontStretch: '70%', letterSpacing: '-0.03em' }} className="num" aria-live="polite">
          {String(run.n_steps).padStart(2, '0')}<span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>/{max}</span>
        </div>
        <div style={{ height: 2, background: 'var(--rule-2)', position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'var(--ink)', transformOrigin: 'left', transform: `scaleX(${Math.min(1, run.n_steps / max)})`, transition: 'transform 600ms var(--ease-out)' }} />
        </div>
        <div className="row"><AgentPlate agent={{ name: run.agent, model_id: run.model_id, provider: run.provider, perception: run.perception }} />{!on && <span className="muted num">{fmtUsd(run.cost_usd, 3)} so far</span>}</div>
        {last && <p className="soft" style={{ fontSize: 'var(--fs-sm)' }}>Step {last.n} · {ACTION_LABELS[last.action] ?? last.action} — {mask(last.reason)}</p>}
      </div>
    </Link>
  )
}

function Onboarding() {
  const { open } = useLaunch()
  const tasks = useTasks()
  const demo = tasks.data?.find((t) => /pi[ée]g|trapped/i.test(t.site ?? ''))
  return (
    <Empty title="No runs yet">
      Launch a first crash-test on the (trapped) demo shop to watch an agent fail and the proof that shows it,
      or add your own site.
      <span className="row" style={{ marginTop: 'var(--s4)' }}>
        {demo && <button className="btn primary" onClick={() => open({ siteId: demo.site_id, taskIds: [demo.id] })}>Try the demo shop</button>}
        <Link className="btn" to="/sites?add=1"><Plus aria-hidden /> Add a site</Link>
      </span>
    </Empty>
  )
}

export default function Today() {
  const queue = useQueue()
  const runs = useRuns({ size: 10, status: undefined }, !!queue.data?.running.length)
  const overview = useOverview({ days: 7 })
  const schedules = useSchedules()
  const scores = useScores({ days: 90 })
  useSites()
  const { on } = usePresentation()

  if (runs.isLoading) return <Loading />
  const recent = runs.data?.items.filter((r) => !['queued', 'running'].includes(r.status)) ?? []
  const upcoming = (schedules.data ?? []).filter((s) => s.next_run_at).sort((a, b) => a.next_run_at!.localeCompare(b.next_run_at!)).slice(0, 3)
  const o = overview.data
  const rateDelta = o && o.rate !== null && o.previous.rate !== null ? o.rate - o.previous.rate : null
  const regressions = (scores.data ?? []).flatMap((s) => s.tasks.filter((t) => t.regression).map((t) => ({ site: s, task: t })))
  const toReview = o?.to_review ?? 0

  return (
    <>
      <PageHead title="Today" sub={capitalize(fmtFull(new Date().toISOString()))} />

      {regressions.map(({ site, task }) => (
        <div key={`${site.site_id}-${task.task_id}`} style={{ marginBottom: 'var(--s3)' }}>
          <Note kind="alert"><b>Regression · {site.site} · {task.task}</b> — {task.regression!.message}. <Link to={`/sites/${site.site_id}`}>View site</Link></Note>
        </div>
      ))}
      {toReview > 0 && (
        <div style={{ marginBottom: 'var(--s3)' }}>
          <Note kind="warn">{toReview} “Needs review” run{toReview === 1 ? ' is' : 's are'} waiting for your review: the judge did not find enough proof. <Link to="/runs?verdict=a_verifier">Review them</Link></Note>
        </div>
      )}

      <Section title="Right now" aside={queue.data && <span>{queue.data.queued_total} queued</span>}>
        {queue.data?.running[0] ? <RunningNow run={queue.data.running[0]} /> : (
          <p className="soft">{queue.data?.paused ? 'The queue is paused.' : queue.data?.pause_reason || 'No run in progress.'}</p>
        )}
        {(queue.data?.queued.length ?? 0) > 0 && (
          <div style={{ marginTop: 'var(--s5)' }}><RunTable runs={queue.data!.queued.slice(0, 5)} compactDate /></div>
        )}
        {upcoming.length > 0 && (
          <div className="row" style={{ marginTop: 'var(--s5)', gap: 'var(--s5)', fontSize: 'var(--fs-sm)' }}>
            <span className="row" style={{ gap: 6 }}><CalendarClock size={16} aria-hidden /><b>Upcoming passes</b></span>
            {upcoming.map((s) => <Link key={s.id} to="/schedules">{s.name} · {fmtDateTime(s.next_run_at)}</Link>)}
          </div>
        )}
      </Section>

      <Section title="Latest verdicts" aside={<Link to="/runs" className="row" style={{ gap: 4 }}>All runs <ArrowRight size={14} aria-hidden /></Link>}>
        {recent.length ? <RunTable runs={recent} compactDate /> : <Onboarding />}
      </Section>

      {o && o.runs > 0 && (
        <Section title="Last 7 days" aside={<Link to="/analytics">Detailed analytics</Link>}>
          <div className="figures" style={{ ['--n' as string]: on ? 2 : 3 }}>
            <Figure label="Success rate" value={o.rate === null ? '—' : Math.round(o.rate)} unit={o.rate === null ? undefined : '%'}
              foot={<>n = {o.valid} valid run{o.valid === 1 ? '' : 's'}{o.ci_low !== null && ` · 90% CI ${fmtPct(o.ci_low)}–${fmtPct(o.ci_high)}`}
                {rateDelta !== null && <> · <span className={`delta ${rateDelta >= 0 ? 'up' : 'down'}`}>{rateDelta >= 0 ? '+' : ''}{Math.round(rateDelta)} pts</span> vs previous 7 d</>}</>} />
            <Figure label="Main blocker" textual value={o.top_blocker ? verdictMeta(o.top_blocker)?.short : 'None'}
              foot={`${o.top_blocker ? `${o.top_blocker_count} run${o.top_blocker_count === 1 ? '' : 's'} · ` : ''}${o.false_success} false success${o.false_success === 1 ? '' : 'es'}`} />
            {!on && <Figure label="Spend" value={fmtUsdNum(o.cost)} unit="$"
              foot={<>{o.runs} run{o.runs === 1 ? '' : 's'} · {o.cost_per_success !== null ? `${fmtUsd(o.cost_per_success)} per success` : 'no successes'}</>} />}
          </div>
        </Section>
      )}
    </>
  )
}
