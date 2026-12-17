import { useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'

import { useBreakdown, useCosts, useIssueStats, useOverview, useScores, useSettings, type StatFilters } from '../api/hooks'
import { Columns, CountBars, HeatMatrix, LineChart, RateBars, VerdictStack } from '../charts/charts'
import { FilterBar, useStatFilters } from '../components/Filters'
import { Empty, Figure, Grade, Loading, PageHead, Reliability, Section } from '../components/ui'
import { fmtDay, fmtDuration, fmtPct, fmtUsd, fmtUsdNum } from '../lib/format'
import { FAMILY_COLOR, Severity, verdictMeta } from '../lib/verdict'

const TABS = [
  { id: 'agents', label: 'By agent' }, { id: 'issues', label: 'By issue' },
  { id: 'sites', label: 'By site' }, { id: 'costs', label: 'Costs' },
]

function ByAgent({ f }: { f: StatFilters }) {
  const rows = useBreakdown('agent', f)
  if (rows.isLoading) return <Loading />
  const data = rows.data ?? []
  if (!data.length) return <Empty title="No runs in this period">Widen the period or launch some runs.</Empty>
  return (
    <div className={rows.isFetching ? 'refetching' : ''}>
      <Section title="Success rate by agent">
        <RateBars rows={data.map((r) => ({ key: r.key, label: r.label, text: r.label, rate: r.rate, lo: r.ci_low, hi: r.ci_high, n: r.valid, sub: r.dominant_failure ? `main failure: ${verdictMeta(r.dominant_failure)?.short}` : undefined, href: `/runs?agent_id=${r.key}` }))} />
      </Section>
      <Section title="Verdict breakdown">
        <VerdictStack rows={data.map((r) => ({ key: r.key, label: r.label, text: r.label, mix: r.verdict_mix }))} />
      </Section>
      <Section title="Efficiency and cost">
        <table className="table">
          <thead><tr><th>Agent</th><th className="num">Runs</th><th className="num">Median steps (successes)</th><th className="num">Average duration</th><th className="num">Cost per success</th><th>False successes</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.key}><td><b>{r.label}</b></td><td className="num">{r.runs}</td><td className="num">{r.median_steps ?? '—'}</td>
              <td className="num">{fmtDuration(r.avg_duration)}</td><td className="num">{fmtUsd(r.cost_per_success)}</td>
              <td className="num" style={{ textAlign: 'left', fontWeight: r.false_success ? 650 : 400 }}>{r.false_success}</td></tr>))}
          </tbody>
        </table>
      </Section>
    </div>
  )
}

function ByIssue({ f }: { f: StatFilters }) {
  const verdicts = useBreakdown('verdict', f)
  const issues = useIssueStats(f)
  if (verdicts.isLoading || issues.isLoading) return <Loading />
  const blockers = (verdicts.data ?? []).filter((v) => v.key !== 'reussi').sort((a, b) => b.runs - a.runs)
  const kinds = issues.data?.kinds ?? []
  const sites = [...new Map((issues.data?.by_site ?? []).map((c) => [c.site_id, c.site])).entries()].map(([key, label]) => ({ key, label }))
  const maxRuns = Math.max(1, ...(issues.data?.by_site ?? []).map((c) => c.runs))
  return (
    <>
      <Section title="Why runs fail" aside={<span>End reason of every unsuccessful run</span>}>
        {blockers.length ? (
          <CountBars unit="runs" rows={blockers.map((v) => {
            const m = verdictMeta(String(v.key))
            return { key: v.key, label: m?.label ?? v.label, text: m?.label ?? v.label, value: v.runs, display: String(v.runs), color: m ? FAMILY_COLOR[m.family] : undefined, href: `/runs?verdict=${v.key}` }
          })} />
        ) : <p className="muted">No failures in this period.</p>}
      </Section>
      <Section title="Issues found on the pages" aside={<span>Dot size = severity</span>}>
        {kinds.length === 0 ? <p className="muted">No issues found.</p> : (
          <table className="table">
            <thead><tr><th>Severity</th><th>Issue</th><th className="num">Runs affected</th><th>Sites</th><th>How to fix</th></tr></thead>
            <tbody>{kinds.map((k) => (
              <tr key={k.kind}><td><Severity value={k.severity} /></td><td><b>{k.label}</b></td><td className="num">{k.runs}</td>
                <td className="soft">{k.sites.join(', ')}</td><td style={{ maxWidth: '56ch' }}>{k.advice}</td></tr>))}
            </tbody>
          </table>
        )}
      </Section>
      {kinds.length > 0 && sites.length > 0 && (
        <Section title="Issues by site" aside={<span>Number of runs where the issue was seen</span>}>
          <HeatMatrix legend="Runs affected" max={maxRuns}
            rows={kinds.map((k) => ({ key: k.kind, label: <span className={`sev ${{ bloquant: 'bloquant', 'élevé': 'eleve', moyen: 'moyen' }[k.severity]}`}><span className="dot" aria-hidden />{k.label}</span>, text: k.label }))}
            cols={sites.map((s) => ({ key: s.key, label: s.label }))}
            cells={(issues.data?.by_site ?? []).map((c) => ({ row: c.kind, col: c.site_id, value: c.runs, label: String(c.runs),
              detail: <div className="tt-row"><b>{c.runs}</b><span>run{c.runs === 1 ? '' : 's'} · {c.occurrences} occurrence{c.occurrences === 1 ? '' : 's'}</span></div>, href: `/sites/${c.site_id}?tab=diagnostics` }))} />        </Section>
      )}
    </>
  )
}

function BySite({ f }: { f: StatFilters }) {
  const scores = useScores(f)
  const navigate = useNavigate()
  const [sel, setSel] = useState<number | null>(null)
  if (scores.isLoading) return <Loading />
  const data = scores.data ?? []
  if (!data.length) return <Empty title="No sites evaluated in this period" />
  const current = data.find((s) => s.site_id === sel) ?? data[0]
  return (
    <>
      <Section title="Agent-readiness ranking">
        <table className="table">
          <thead><tr><th className="num">Rank</th><th>Site</th><th>Score</th><th className="num">Success</th><th>90% CI</th><th>Reliability</th><th>Signal</th></tr></thead>
          <tbody>{data.map((s, i) => (
            <tr key={s.site_id} className="link-row" onClick={() => setSel(s.site_id)} onDoubleClick={() => navigate(`/sites/${s.site_id}`)}
              style={{ background: current.site_id === s.site_id ? 'var(--paper-2)' : undefined }}>
              <td className="num">{i + 1}</td><td><b>{s.site}</b></td><td><Grade grade={s.grade} score={s.score} /></td>
              <td className="num">{fmtPct(s.rate)}</td><td className="num muted">{s.ci_low !== null ? `${fmtPct(s.ci_low)}–${fmtPct(s.ci_high)}` : '—'}</td>
              <td><Reliability value={s.reliability} n={s.valid} /></td>
              <td>{s.regressions ? <span className="tag alert">regression</span> : s.provisional ? <span className="tag warn">provisional</span> : null}</td></tr>))}
          </tbody>
        </table>
      </Section>
      <Section title={`Trend · ${current.site}`} aside={<Link to={`/sites/${current.site_id}`}>Open site</Link>}>
        {current.trend.length ? <LineChart series={[{ key: current.site_id, label: 'Score', color: 'var(--ink)', points: current.trend.map((p) => ({ x: p.date, y: p.score })) }]} xFmt={fmtDay} />
          : <p className="muted">Not enough data points.</p>}
      </Section>
    </>
  )
}

function CostsView({ f }: { f: StatFilters }) {
  const costs = useCosts(f)
  const overview = useOverview(f)
  const settings = useSettings()
  if (costs.isLoading) return <Loading />
  const c = costs.data
  if (!c || !c.per_day.length) return <Empty title="No spend in this period" />
  const daily = Number(settings.data?.portal.daily_budget_usd ?? 0)
  return (
    <>
      <div className="figures" style={{ ['--n' as string]: 3 }}>
        <Figure label="Spend over the period" value={fmtUsdNum(c.total)} unit="$" foot={`${overview.data?.runs ?? 0} run${overview.data?.runs === 1 ? '' : 's'}`} />
        <Figure label="Cost per success" value={overview.data?.cost_per_success !== null && overview.data?.cost_per_success !== undefined ? fmtUsdNum(overview.data.cost_per_success) : '—'} unit="$" foot="Agent + judge" />
        <Figure label="Average cost per run" value={overview.data?.runs ? fmtUsdNum(c.total / overview.data.runs) : '—'} unit="$" foot="Indicative prices from config.toml" />
      </div>
      <Section title="Spend per day">
        <Columns data={c.per_day.map((d) => ({ x: d.date, y: d.cost }))} fmt={(v) => fmtUsd(v)} xFmt={fmtDay}
          refLine={daily ? { y: daily, label: `Daily budget ${fmtUsd(daily, 0)}` } : undefined} />
      </Section>
      <Section title="By agent">
        <CountBars unit="spent" rows={c.per_agent.map((a) => ({ key: a.label, label: a.label, text: a.label, value: a.cost, display: fmtUsd(a.cost) }))} />
      </Section>
      <Section title="By trigger">
        <CountBars unit="spent" rows={c.per_trigger.map((a) => ({ key: a.label, label: { manuel: 'Manual launches', planifie: 'Schedules', import: 'Imports' }[a.label] ?? a.label, text: { manuel: 'Manual launches', planifie: 'Schedules', import: 'Imports' }[a.label] ?? a.label, value: a.cost, display: fmtUsd(a.cost) }))} />
      </Section>
    </>
  )
}

export default function Analyses() {
  const raw = useParams().tab ?? 'agents'
  // Legacy French tab ids (old bookmarks) map onto the English ones.
  const tab = ({ obstacles: 'issues', couts: 'costs' } as Record<string, string>)[raw] ?? raw
  const [f, set] = useStatFilters({ days: 30 })
  return (
    <>
      <PageHead title="Analytics" sub="Rates only count valid runs: technical errors, runs that need review and cancellations are excluded. Every rate is shown with its number of runs and a confidence interval." />
      <nav className="tabs" aria-label="Analytics views">
        {TABS.map((t) => <NavLink key={t.id} to={`/analytics/${t.id}${location.search}`} aria-current={tab === t.id ? 'page' : undefined}>{t.label}</NavLink>)}
      </nav>
      <FilterBar f={f} set={set} agent={tab !== 'agents'} />
      {tab === 'agents' && <ByAgent f={f} />}
      {tab === 'issues' && <ByIssue f={f} />}
      {tab === 'sites' && <BySite f={f} />}
      {tab === 'costs' && <CostsView f={f} />}
    </>
  )
}
