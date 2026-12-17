import { Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useRun, useRuns, useSites, useTasks } from '../api/hooks'
import type { Site } from '../api/types'
import { useLaunch } from '../components/LaunchDrawer'
import { AgentPlate, Empty, Grade, Loading, PageHead, Reliability, Section } from '../components/ui'
import { fmtDateTime, fmtPct } from '../lib/format'
import { severityLabel, VerdictMark } from '../lib/verdict'

const SEVERITIES = ['bloquant', 'élevé', 'moyen'] as const
const SEV_CLASS = { bloquant: 'bloquant', 'élevé': 'eleve', moyen: 'moyen' }

/** One column: the same task on one site, latest run, plate aligned to the shared framing. */
function Side({ title, site, taskName }: { title: string; site?: Site; taskName: string }) {
  const tasks = useTasks(site?.id)
  const task = tasks.data?.find((t) => t.name === taskName)
  const runs = useRuns({ task_id: task?.id ?? -1, status: 'done', size: 1 })
  const last = runs.data?.items[0]
  const detail = useRun(last?.id ?? 0)
  const { open } = useLaunch()
  if (!site) return <div />
  const counts = SEVERITIES.map((sev) => ({ sev, n: detail.data?.issues.filter((i) => i.severity === sev).length ?? 0 }))
  return (
    <div style={{ display: 'grid', gap: 'var(--s4)', alignContent: 'start' }}>
      <div style={{ borderTop: '2px solid var(--rule)', paddingTop: 'var(--s3)' }}>
        <h2 style={{ fontSize: 'var(--fs-xl)', fontWeight: 650, fontStretch: '85%' }}>{title} · <Link to={`/sites/${site.id}`} style={{ textDecoration: 'none' }}>{site.name}</Link></h2>
      </div>
      <figure style={{ margin: 0 }}>
        <div className={site.kind !== 'demo' && last?.final_capture ? 'third-media' : ''} style={{ aspectRatio: '16 / 10', border: '1px solid var(--ink)', background: 'var(--paper-2)', overflow: 'hidden' }}>
          {last?.final_capture
            ? <img src={last.final_capture} alt={`Final page of the latest run on ${site.name}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            : <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 'var(--s5)', textAlign: 'center' }}>
                <div style={{ display: 'grid', gap: 'var(--s3)', justifyItems: 'center' }}>
                  <p className="soft">No finished run for “{taskName}” on this site.</p>
                  {task && <button className="btn primary" onClick={() => open({ siteId: site.id, taskIds: [task.id], agentIds: task.agent_ids })}><Play aria-hidden /> Launch the same run here</button>}
                </div>
              </div>}
        </div>
        <figcaption style={{ fontSize: 'var(--fs-xs)', color: 'var(--ink-2)', marginTop: 6 }}>
          {last ? <>Final page · <Link to={`/runs/${last.id}`}>run of {fmtDateTime(last.finished_at)}</Link></> : 'No final page yet'}
        </figcaption>
      </figure>
      <dl style={{ display: 'grid', gridTemplateColumns: '150px minmax(0, 1fr)', gap: '10px var(--s4)', margin: 0, fontSize: 'var(--fs-sm)', alignItems: 'center' }}>
        <dt className="label">Latest verdict</dt><dd style={{ margin: 0 }}>{last ? <VerdictMark code={last.verdict_code} /> : <span className="muted">—</span>}</dd>
        <dt className="label">Agent</dt><dd style={{ margin: 0 }}>{last ? <AgentPlate agent={{ name: last.agent, model_id: last.model_id, provider: last.provider, perception: last.perception }} /> : '—'}</dd>
        <dt className="label">Site score</dt><dd style={{ margin: 0 }}><Grade grade={site.grade} score={typeof site.score === 'number' ? site.score : null} /></dd>
        <dt className="label">Success rate</dt><dd style={{ margin: 0 }} className="row">{fmtPct(site.rate)} {site.runs ? <Reliability value={site.reliability} n={site.runs} /> : null}</dd>
        <dt className="label">Issues found</dt>
        <dd style={{ margin: 0 }} className="row">{detail.data ? counts.map((c) => (
          <span key={c.sev} className={`sev ${SEV_CLASS[c.sev]}`}><span className="dot" aria-hidden />{c.n} {severityLabel(c.sev).toLowerCase()}</span>
        )) : <span className="muted">—</span>}</dd>
        <dt className="label">Steps</dt><dd style={{ margin: 0 }} className="num">{last ? last.n_steps : '—'}</dd>
      </dl>
    </div>
  )
}

export default function BeforeAfter() {
  const sites = useSites()
  const [params, setParams] = useSearchParams()
  const list = sites.data ?? []
  const demoTrap = list.find((s) => s.kind === 'demo' && /pi[ée]g|trapped/i.test(s.name))
  const demoFix = list.find((s) => s.kind === 'demo' && /corrig|fixed/i.test(s.name))
  const beforeId = Number(params.get('before') ?? params.get('avant')) || demoTrap?.id || list[0]?.id
  const afterId = Number(params.get('after') ?? params.get('apres')) || demoFix?.id || list[1]?.id
  const before = list.find((s) => s.id === beforeId)
  const after = list.find((s) => s.id === afterId)
  const beforeTasks = useTasks(before?.id)
  const afterTasks = useTasks(after?.id)
  // Only tasks present on both sides (same name) are compared: never two different tasks.
  const common = useMemo(() => {
    const names = new Set(afterTasks.data?.map((t) => t.name) ?? [])
    return [...new Set(beforeTasks.data?.map((t) => t.name).filter((n) => names.has(n)) ?? [])]
  }, [beforeTasks.data, afterTasks.data])
  const [chosen, setChosen] = useState('')
  const taskName = common.includes(chosen) ? chosen : common[0] ?? ''
  useEffect(() => { if (chosen && !common.includes(chosen) && common.length) setChosen(common[0]) }, [common, chosen])
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); n.set(k, v); setParams(n, { replace: true }) }

  if (sites.isLoading) return <Loading />
  if (list.length < 2) return <Empty title="Two sites are needed">Add the fixed version of a site (or a staging environment) to compare before and after the fix.</Empty>
  const loadingTasks = beforeTasks.isLoading || afterTasks.isLoading
  return (
    <>
      <PageHead title="Before / after" sub="The same task, before and after the site was fixed. Both final pages are shown with the same framing so they can be compared at a glance." />
      <div className="filters" role="group" aria-label="Comparison selection">
        <div className="field"><label htmlFor="ba-before">Before</label>
          <select id="ba-before" className="select" value={beforeId} onChange={(e) => set('before', e.target.value)}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label htmlFor="ba-after">After</label>
          <select id="ba-after" className="select" value={afterId} onChange={(e) => set('after', e.target.value)}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label htmlFor="ba-task">Task</label>
          <select id="ba-task" className="select" value={taskName} disabled={!common.length} onChange={(e) => setChosen(e.target.value)}>
            {common.length ? common.map((n) => <option key={n} value={n}>{n}</option>) : <option value="">No common task</option>}
          </select></div>
      </div>
      {loadingTasks ? <Loading /> : !taskName ? (
        <Empty title="No task in common between these two sites">
          Before / after compares the same task on two sites. On “{after?.name}”, create a task with the same name as a task of “{before?.name}” (for example by duplicating it), then launch it.
        </Empty>
      ) : (
        <Section title={taskName}>
          <div className="grid-12">
            <div className="span-6"><Side title="Before" site={before} taskName={taskName} /></div>
            <div className="span-6"><Side title="After" site={after} taskName={taskName} /></div>
          </div>
        </Section>
      )}
    </>
  )
}
