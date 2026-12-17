import { Pause, Play } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAgents, useMatrix, useRun, useRuns, useTasks } from '../api/hooks'
import { HeatMatrix } from '../charts/charts'
import { FilterBar, useStatFilters } from '../components/Filters'
import { AgentPlate, Empty, Loading, PageHead, Reliability, Section } from '../components/ui'
import { fmtDuration, fmtPct, fmtUsd } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { VerdictMark, verdictMeta } from '../lib/verdict'

const RELIABILITY_LABEL: Record<string, string> = { indicatif: 'indicative', fiable: 'reliable', publiable: 'publishable' }

function SideBySide({ ids }: { ids: number[] }) {
  const a = useRun(ids[0])
  const b = useRun(ids[1])
  const refs = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)]
  const [playing, setPlaying] = useState(false)
  const toggle = () => {
    const vids = refs.map((r) => r.current).filter(Boolean) as HTMLVideoElement[]
    if (playing) vids.forEach((v) => v.pause())
    else { vids.forEach((v) => { v.currentTime = 0 }); vids.forEach((v) => v.play()) }
    setPlaying(!playing)
  }
  return (
    <div style={{ display: 'grid', gap: 'var(--s3)' }}>
      <button className="btn primary" style={{ justifySelf: 'start' }} onClick={toggle}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />} {playing ? 'Pause' : 'Replay side by side'}</button>
      <div className="grid-12">
        {[a, b].map((q, i) => q.data && (
          <figure key={i} className="span-6" style={{ margin: 0, display: 'grid', gap: 'var(--s2)' }}>
            <div className="row"><AgentPlate agent={{ name: q.data.agent, model_id: q.data.model_id, provider: q.data.provider, perception: q.data.perception }} /><VerdictMark code={q.data.verdict_code} /></div>
            {q.data.video ? <div className={q.data.site_kind === 'demo' ? '' : 'third-media'}><video ref={refs[i]} src={q.data.video} poster={q.data.final_capture ?? undefined} muted preload="metadata" onEnded={() => setPlaying(false)} style={{ width: '100%', aspectRatio: '16 / 10', background: '#000', border: '1px solid var(--ink)' }} /></div>
              : <p className="muted">No video.</p>}
            <figcaption style={{ fontSize: 'var(--fs-xs)' }}><Link to={`/runs/${q.data.id}`}>Open this run's proof</Link> · {q.data.n_steps} step{q.data.n_steps === 1 ? '' : 's'} · {fmtDuration(q.data.duration_s)}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}

export default function Compare() {
  const [f, set] = useStatFilters({ days: 90 })
  const tasks = useTasks()
  const agents = useAgents()
  const matrix = useMatrix(f, 'task', 'agent')
  const { on } = usePresentation()
  const busiest = useMemo(() => {
    const counts = new Map<number | string, number>()
    for (const c of matrix.data?.cells ?? []) if (c.valid) counts.set(c.row, (counts.get(c.row) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }, [matrix.data])
  const taskId = f.task_id ?? (typeof busiest === 'number' ? busiest : undefined) ?? tasks.data?.[0]?.id
  const runs = useRuns({ task_id: taskId, status: 'done', size: 100 })

  const latestByAgent = useMemo(() => {
    const m = new Map<number, number>()
    for (const r of runs.data?.items ?? []) if (!m.has(r.agent_id) && r.verdict_code) m.set(r.agent_id, r.id)
    return m
  }, [runs.data])
  const cells = (matrix.data?.cells ?? []).filter((c) => c.row === taskId)
  const cols = (matrix.data?.cols ?? []).filter((c) => cells.some((x) => x.col === c.key))
  const agentOf = (id: number | string) => agents.data?.find((a) => a.id === id)
  const pair = [...latestByAgent.values()].slice(0, 2)

  return (
    <>
      <PageHead title="Compare agents" sub="Same site, same task: each column is an agent. Every value opens the matching runs." />
      <FilterBar f={f} set={set} site={false} agent={false} />
      <div className="field" style={{ maxWidth: 520, marginBottom: 'var(--s5)' }}>
        <label htmlFor="c-task">Task</label>
        <select id="c-task" className="select" value={taskId ?? ''} onChange={(e) => set({ task_id: Number(e.target.value) })}>
          {tasks.data?.map((t) => <option key={t.id} value={t.id}>{t.site} · {t.name}</option>)}
        </select>
      </div>

      {matrix.isLoading ? <Loading /> : !cols.length ? <Empty title="No runs for this task in this period">Launch this task with several agents to compare them.</Empty> : (
        <>
          <Section title="Head to head">
            <div className="table-wrap">
              <table className="table" style={{ fontSize: 'var(--fs-md)', tableLayout: 'fixed' }}>
                <thead><tr><th style={{ width: 200 }} />{cols.map((c) => { const a = agentOf(c.key); return (
                  <th key={c.key} style={{ whiteSpace: 'normal', verticalAlign: 'bottom' }}>
                    {a ? <AgentPlate agent={a} stacked /> : c.label}
                  </th>) })}</tr></thead>
                <tbody>
                  <tr><th scope="row">Success rate</th>{cols.map((c) => { const x = cells.find((y) => y.col === c.key)!; return <td key={c.key}><Link to={`/runs?task_id=${taskId}&agent_id=${c.key}`} style={{ fontSize: 'var(--fs-2xl)', fontWeight: 650, fontStretch: '78%', textDecoration: 'none' }}>{fmtPct(x.rate)}</Link><div><Reliability value={x.reliability} n={x.valid} /></div></td> })}</tr>
                  <tr><th scope="row">Median steps</th>{cols.map((c) => <td key={c.key} className="num" style={{ textAlign: 'left' }}>{cells.find((y) => y.col === c.key)?.median_steps ?? '—'}</td>)}</tr>
                  <tr><th scope="row">Average duration</th>{cols.map((c) => <td key={c.key} className="num" style={{ textAlign: 'left' }}>{fmtDuration(cells.find((y) => y.col === c.key)?.avg_duration)}</td>)}</tr>
                  {!on && <tr><th scope="row">Cost per success</th>{cols.map((c) => <td key={c.key} className="num" style={{ textAlign: 'left' }}>{fmtUsd(cells.find((y) => y.col === c.key)?.cost_per_success)}</td>)}</tr>}
                  <tr><th scope="row">Main failure</th>{cols.map((c) => { const d = cells.find((y) => y.col === c.key)?.dominant_failure; return <td key={c.key} className="wrap">{d ? <VerdictMark code={d} label={verdictMeta(d)?.short} /> : <span className="muted">none</span>}</td> })}</tr>
                </tbody>
              </table>
            </div>
          </Section>
          {pair.length === 2 && (
            <Section title="Replay side by side" aside={<span>Latest run of each agent</span>}>
              <SideBySide ids={pair} />
            </Section>
          )}
        </>
      )}

      {matrix.data && matrix.data.rows.length > 0 && (
        <Section title="All tasks × all agents">
          <HeatMatrix legend="Success rate" max={100}
            rows={matrix.data.rows.map((r) => { const t = tasks.data?.find((x) => x.id === r.key); const text = t ? `${t.site} · ${t.name}` : r.label
              return { key: r.key, label: t ? <span><span className="muted" style={{ fontWeight: 500 }}>{t.site}</span><br />{t.name}</span> : r.label, text } })}
            cols={matrix.data.cols.map((c) => ({ key: c.key, label: c.label }))}
            cells={matrix.data.cells.map((c) => ({ row: c.row, col: c.col, value: c.rate, label: c.rate === null ? 'n/a' : `${Math.round(c.rate)}% · n=${c.valid}`,
              detail: <><div className="tt-row"><b>{c.rate === null ? '—' : `${Math.round(c.rate)}%`}</b><span>over {c.valid} valid run{c.valid === 1 ? '' : 's'}</span></div><div className="tt-row"><span>{RELIABILITY_LABEL[c.reliability] ?? c.reliability}</span></div></>,
              href: `/runs?task_id=${c.row}&agent_id=${c.col}` }))} />
        </Section>
      )}
    </>
  )
}
