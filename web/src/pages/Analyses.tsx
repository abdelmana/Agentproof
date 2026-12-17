import { useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'

import { useBreakdown, useCosts, useIssueStats, useOverview, useScores, useSettings, type StatFilters } from '../api/hooks'
import { Columns, CountBars, HeatMatrix, LineChart, RateBars, VerdictStack } from '../charts/charts'
import { FilterBar, useStatFilters } from '../components/Filters'
import { Empty, Figure, Grade, Loading, PageHead, Reliability, Section } from '../components/ui'
import { fmtDay, fmtDuration, fmtPct, fmtUsd } from '../lib/format'
import { FAMILY_COLOR, Severity, verdictMeta } from '../lib/verdict'

const TABS = [
  { id: 'agents', label: 'Par agent' }, { id: 'obstacles', label: 'Par obstacle' },
  { id: 'sites', label: 'Par site' }, { id: 'couts', label: 'Coûts' },
]

function ByAgent({ f }: { f: StatFilters }) {
  const rows = useBreakdown('agent', f)
  if (rows.isLoading) return <Loading />
  const data = rows.data ?? []
  if (!data.length) return <Empty title="Aucun essai sur cette période">Élargissez la période ou lancez des essais.</Empty>
  return (
    <div className={rows.isFetching ? 'refetching' : ''}>
      <Section title="Taux de réussite par agent">
        <RateBars rows={data.map((r) => ({ key: r.key, label: r.label, text: r.label, rate: r.rate, lo: r.ci_low, hi: r.ci_high, n: r.valid, sub: r.dominant_failure ? `échec dominant : ${verdictMeta(r.dominant_failure)?.short}` : undefined, href: `/essais?agent_id=${r.key}` }))} />
      </Section>
      <Section title="Répartition des verdicts">
        <VerdictStack rows={data.map((r) => ({ key: r.key, label: r.label, text: r.label, mix: r.verdict_mix }))} />
      </Section>
      <Section title="Efficacité et coût">
        <table className="table">
          <thead><tr><th>Agent</th><th className="num">Essais</th><th className="num">Médiane d'étapes (réussites)</th><th className="num">Durée moyenne</th><th className="num">Coût par réussite</th><th>Fausses réussites</th></tr></thead>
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

function ByObstacle({ f }: { f: StatFilters }) {
  const verdicts = useBreakdown('verdict', f)
  const issues = useIssueStats(f)
  if (verdicts.isLoading || issues.isLoading) return <Loading />
  const blockers = (verdicts.data ?? []).filter((v) => v.key !== 'reussi').sort((a, b) => b.runs - a.runs)
  const kinds = issues.data?.kinds ?? []
  const sites = [...new Map((issues.data?.by_site ?? []).map((c) => [c.site_id, c.site])).entries()].map(([key, label]) => ({ key, label }))
  const maxRuns = Math.max(1, ...(issues.data?.by_site ?? []).map((c) => c.runs))
  return (
    <>
      <Section title="Pourquoi les essais échouent" aside={<span>Motif de fin de chaque essai non réussi</span>}>
        {blockers.length ? (
          <CountBars unit="essais" rows={blockers.map((v) => {
            const m = verdictMeta(String(v.key))
            return { key: v.key, label: m?.label ?? v.label, text: m?.label ?? v.label, value: v.runs, display: String(v.runs), color: m ? FAMILY_COLOR[m.family] : undefined, href: `/essais?verdict=${v.key}` }
          })} />
        ) : <p className="muted">Aucun échec sur la période.</p>}
      </Section>
      <Section title="Obstacles relevés sur les pages" aside={<span>Taille du point = gravité</span>}>
        {kinds.length === 0 ? <p className="muted">Aucun obstacle relevé.</p> : (
          <table className="table">
            <thead><tr><th>Gravité</th><th>Obstacle</th><th className="num">Essais touchés</th><th>Sites</th><th>Comment corriger</th></tr></thead>
            <tbody>{kinds.map((k) => (
              <tr key={k.kind}><td><Severity value={k.severity} /></td><td><b>{k.label}</b></td><td className="num">{k.runs}</td>
                <td className="soft">{k.sites.join(', ')}</td><td style={{ maxWidth: '56ch' }}>{k.advice}</td></tr>))}
            </tbody>
          </table>
        )}
      </Section>
      {kinds.length > 0 && sites.length > 0 && (
        <Section title="Obstacles par site" aside={<span>Nombre d'essais où l'obstacle a été vu</span>}>
          <HeatMatrix legend="Essais touchés" max={maxRuns}
            rows={kinds.map((k) => ({ key: k.kind, label: <span className={`sev ${{ bloquant: 'bloquant', 'élevé': 'eleve', moyen: 'moyen' }[k.severity]}`}><span className="dot" aria-hidden />{k.label}</span>, text: k.label }))}
            cols={sites.map((s) => ({ key: s.key, label: s.label }))}
            cells={(issues.data?.by_site ?? []).map((c) => ({ row: c.kind, col: c.site_id, value: c.runs, label: String(c.runs),
              detail: <div className="tt-row"><b>{c.runs}</b><span>essai(s) · {c.occurrences} occurrence(s)</span></div>, href: `/sites/${c.site_id}?tab=diagnostic` }))} />        </Section>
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
  if (!data.length) return <Empty title="Aucun site évalué sur cette période" />
  const current = data.find((s) => s.site_id === sel) ?? data[0]
  return (
    <>
      <Section title="Classement Prêt pour les agents">
        <table className="table">
          <thead><tr><th className="num">Rang</th><th>Site</th><th>Score</th><th className="num">Réussite</th><th>IC 90 %</th><th>Fiabilité</th><th>Signal</th></tr></thead>
          <tbody>{data.map((s, i) => (
            <tr key={s.site_id} className="link-row" onClick={() => setSel(s.site_id)} onDoubleClick={() => navigate(`/sites/${s.site_id}`)}
              style={{ background: current.site_id === s.site_id ? 'var(--paper-2)' : undefined }}>
              <td className="num">{i + 1}</td><td><b>{s.site}</b></td><td><Grade grade={s.grade} score={s.score} /></td>
              <td className="num">{fmtPct(s.rate)}</td><td className="num muted">{s.ci_low !== null ? `${fmtPct(s.ci_low)}–${fmtPct(s.ci_high)}` : '—'}</td>
              <td><Reliability value={s.reliability} n={s.valid} /></td>
              <td>{s.regressions ? <span className="tag alert">régression</span> : s.provisional ? <span className="tag warn">provisoire</span> : null}</td></tr>))}
          </tbody>
        </table>
      </Section>
      <Section title={`Évolution · ${current.site}`} aside={<Link to={`/sites/${current.site_id}`}>Ouvrir le site</Link>}>
        {current.trend.length ? <LineChart series={[{ key: current.site_id, label: 'Score', color: 'var(--ink)', points: current.trend.map((p) => ({ x: p.date, y: p.score })) }]} xFmt={fmtDay} />
          : <p className="muted">Pas assez de points.</p>}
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
  if (!c || !c.per_day.length) return <Empty title="Aucune dépense sur cette période" />
  const daily = Number(settings.data?.portal.daily_budget_usd ?? 0)
  return (
    <>
      <div className="figures" style={{ ['--n' as string]: 3 }}>
        <Figure label="Dépense sur la période" value={fmtUsd(c.total).replace(' $', '')} unit="$" foot={`${overview.data?.runs ?? 0} essais`} />
        <Figure label="Coût par réussite" value={overview.data?.cost_per_success !== null && overview.data?.cost_per_success !== undefined ? fmtUsd(overview.data.cost_per_success).replace(' $', '') : '—'} unit="$" foot="Agent + juge" />
        <Figure label="Coût moyen d'un essai" value={overview.data?.runs ? fmtUsd(c.total / overview.data.runs).replace(' $', '') : '—'} unit="$" foot="Tarifs indicatifs de config.toml" />
      </div>
      <Section title="Dépense par jour">
        <Columns data={c.per_day.map((d) => ({ x: d.date, y: d.cost }))} fmt={(v) => fmtUsd(v)} xFmt={fmtDay}
          refLine={daily ? { y: daily, label: `Budget du jour ${fmtUsd(daily, 0)}` } : undefined} />
      </Section>
      <Section title="Par agent">
        <CountBars unit="dépensés" rows={c.per_agent.map((a) => ({ key: a.label, label: a.label, text: a.label, value: a.cost, display: fmtUsd(a.cost) }))} />
      </Section>
      <Section title="Par origine">
        <CountBars unit="dépensés" rows={c.per_trigger.map((a) => ({ key: a.label, label: { manuel: 'Lancements manuels', planifie: 'Planifications', import: 'Imports' }[a.label] ?? a.label, text: a.label, value: a.cost, display: fmtUsd(a.cost) }))} />
      </Section>
    </>
  )
}

export default function Analyses() {
  const tab = useParams().tab ?? 'agents'
  const [f, set] = useStatFilters({ days: 30 })
  return (
    <>
      <PageHead title="Analyses" sub="Les taux ne comptent que les essais valides : les erreurs techniques, les essais à vérifier et les annulations en sont exclus. Chaque taux est donné avec son nombre d'essais et un intervalle de confiance." />
      <nav className="tabs" aria-label="Vues d'analyse">
        {TABS.map((t) => <NavLink key={t.id} to={`/analyses/${t.id}${location.search}`} aria-current={tab === t.id ? 'page' : undefined}>{t.label}</NavLink>)}
      </nav>
      <FilterBar f={f} set={set} agent={tab !== 'agents'} />
      {tab === 'agents' && <ByAgent f={f} />}
      {tab === 'obstacles' && <ByObstacle f={f} />}
      {tab === 'sites' && <BySite f={f} />}
      {tab === 'couts' && <CostsView f={f} />}
    </>
  )
}
