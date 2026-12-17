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
import { fmtDateTime, fmtDay, fmtPct, fmtUsd } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { Severity } from '../lib/verdict'

const TABS = [
  { id: 'synthese', label: 'Synthèse' }, { id: 'taches', label: 'Tâches' }, { id: 'essais', label: 'Essais' },
  { id: 'diagnostic', label: 'Diagnostic' }, { id: 'planifications', label: 'Planifications' },
]
const TRAPS: Record<string, string> = {
  cookie_banner: 'Bannière cookies plein écran, fermeture « ✕ » sans libellé',
  unlabeled_button: '« Ajouter au panier » : icône sans texte ni rôle',
  custom_date_picker: 'Calendrier fait maison en <div>',
  fake_captcha: 'Code anti-robot avant de commander',
}

function TaskList({ tasks, siteId }: { tasks: Task[]; siteId: number }) {
  const { open } = useLaunch()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const dup = useMutation({ mutationFn: (id: number) => post<Task>(`/tasks/${id}/duplicate`), onSuccess: (t) => { qc.invalidateQueries({ queryKey: ['site', siteId] }); navigate(`/taches/${t.id}`) } })
  if (!tasks.length) return <Empty title="Aucune tâche" action={<Link className="btn primary" to={`/taches/nouvelle?site=${siteId}`}>Créer une tâche</Link>}>Une tâche décrit ce que l'agent doit accomplir sur ce site : chercher un prix, ajouter au panier, créer un compte…</Empty>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Tâche</th><th>Niveau</th><th className="num">Agents</th><th className="num">Essais / agent</th><th>État</th><th /></tr></thead>
        <tbody>{tasks.map((t) => (
          <tr key={t.id}>
            <td><Link to={`/taches/${t.id}`} style={{ fontWeight: 600, textDecoration: 'none' }}>{t.name}</Link>{t.importance === 2 && <span className="tag ink" style={{ marginLeft: 6 }}>critique</span>}<div className="url">{t.start_url}</div></td>
            <td>{t.safety_label}</td>
            <td className="num">{t.agent_ids.length}</td>
            <td className="num">{t.runs_per_agent}</td>
            <td>{t.problems?.length ? <span className="tag alert" title={t.problems.map((p) => p.message).join('\n')}>à corriger</span> : <span className="tag">prête</span>}</td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              <button className="btn small" onClick={() => open({ siteId, taskIds: [t.id], agentIds: t.agent_ids })}><Play aria-hidden /> Lancer</button>{' '}
              <Link className="icon-btn" to={`/taches/${t.id}`} title="Modifier"><Pencil aria-hidden /><span className="visually-hidden">Modifier</span></Link>
              <button className="icon-btn" title="Dupliquer" onClick={() => dup.mutate(t.id)}><Copy aria-hidden /><span className="visually-hidden">Dupliquer</span></button>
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
  if (!kinds.length) return <Empty title="Aucun obstacle relevé">Rien n'a gêné les agents sur les pages visitées ces 90 derniers jours.</Empty>
  return (
    <div style={{ display: 'grid', gap: 0, borderTop: '1px solid var(--rule)' }}>
      {kinds.map((k) => (
        <article key={k.kind} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0, 1fr) minmax(0, 1fr)', gap: 'var(--s5)', padding: 'var(--s4) 0', borderBottom: '1px solid var(--rule-2)' }}>
          <Severity value={k.severity} />
          <div><h3 style={{ fontSize: 'var(--fs-lg)' }}>{k.label}</h3><p className="soft" style={{ fontSize: 'var(--fs-sm)', marginTop: 4 }}>Vu dans {k.runs} essai{k.runs > 1 ? 's' : ''}</p>
            <ul style={{ margin: 'var(--s2) 0 0', paddingLeft: 18, fontSize: 'var(--fs-sm)' }}>
              {k.examples.slice(0, 4).map((e, i) => <li key={i}><code>{e.page}</code> · <code>{e.element}</code>{e.sample && <span className="muted"> « {e.sample} »</span>} · <Link to={`/essais/${e.run_id}`}>essai</Link></li>)}
            </ul></div>
          <div><span className="label">Comment corriger</span><p style={{ marginTop: 4 }}>{k.advice}</p></div>
        </article>
      ))}
    </div>
  )
}

export default function SiteDetail() {
  const id = Number(useParams().id)
  const site = useSite(id)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'synthese'
  const runs = useRuns({ site_id: id, size: 50 }, tab === 'essais')
  const { open } = useLaunch()
  const { on } = usePresentation()
  const qc = useQueryClient()
  const traps = useMutation({
    mutationFn: (demo_traps: Record<string, boolean>) => patch(`/sites/${id}`, { demo_traps }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['site', id] }),
  })

  if (site.isLoading) return <Loading />
  if (site.error || !site.data) return <ErrorNote error={site.error ?? 'Site introuvable'} />
  const s = site.data
  const sc = s.score
  const tasks = s.tasks

  return (
    <>
      <PageHead
        back={<Link to="/sites" className="row soft" style={{ gap: 4, textDecoration: 'none' }}><ArrowLeft size={14} aria-hidden /> Sites</Link>}
        title={s.name}
        sub={<span className="row"><span className={s.kind === 'demo' ? '' : 'mono'}>{s.kind === 'demo' ? 'Boutique démo locale' : s.base_url}</span>
          <span className="tag">{s.kind === 'demo' ? 'démo' : s.ownership === 'tiers' ? 'site tiers' : 'propriétaire'}</span>{s.notes && <span className="soft">{s.notes}</span>}</span>}
        actions={<>
          <Link className="btn" to={`/taches/nouvelle?site=${id}`}><Plus aria-hidden /> Nouvelle tâche</Link>
          <button className="btn primary" disabled={!tasks.length} onClick={() => open({ siteId: id })}><Play aria-hidden /> Lancer</button>
        </>} />

      <nav className="tabs" aria-label="Sections du site">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}>{t.label}</button>)}
      </nav>

      {tab === 'synthese' && (
        <>
          {sc ? (
            <div className="figures" style={{ ['--n' as string]: on ? 3 : 4 }}>
              <Figure label="Score Prêt pour les agents" value={<span style={{ fontSize: '0.62em' }}><Grade grade={sc.grade} score={sc.score} /></span>} foot={sc.provisional ? 'Provisoire : trop d’essais à vérifier' : `Sur 90 jours · ${sc.tasks.length} tâche(s)`} />
              <Figure label="Taux de réussite" value={sc.rate === null ? '—' : Math.round(sc.rate)} unit={sc.rate === null ? undefined : '%'} foot={<><Reliability value={sc.reliability} n={sc.valid} /> {sc.ci_low !== null && `IC 90 % ${fmtPct(sc.ci_low)}–${fmtPct(sc.ci_high)}`}</>} />
              <Figure label="Fausses réussites" value={sc.false_success} foot="L'agent croyait avoir fini, le juge a prouvé le contraire" />
              {!on && <Figure label="Dépense" value={fmtUsd(sc.cost).replace(' $', '')} unit="$" foot={`${sc.runs} essais · dernier ${fmtDateTime(sc.last_run_at)}`} />}
            </div>
          ) : <Empty title="Pas encore de score" action={tasks.length ? <button className="btn primary" onClick={() => open({ siteId: id })}>Lancer un premier essai</button> : <Link className="btn primary" to={`/taches/nouvelle?site=${id}`}>Créer une tâche</Link>}>Le score apparaît après le premier essai terminé.</Empty>}

          {sc && sc.trend.length === 1 && (
            <Section title="Évolution du score"><p className="soft">Un seul jour d'essais pour l'instant (score {Math.round(sc.trend[0].score)}). La courbe apparaîtra dès le deuxième jour.</p></Section>
          )}
          {sc && sc.trend.length > 1 && (
            <Section title="Évolution du score">
              <LineChart series={[{ key: 'score', label: 'Score', color: 'var(--ink)', points: sc.trend.map((p) => ({ x: p.date, y: p.score })) }]} xFmt={fmtDay} />
            </Section>
          )}

          {sc && (
            <Section title="Score par tâche">
              <table className="table">
                <thead><tr><th>Tâche</th><th>Score</th><th className="num">Réussite</th><th>Fiabilité</th><th>Signal</th></tr></thead>
                <tbody>{sc.tasks.map((t) => (
                  <tr key={t.task_id}><td><b>{t.task}</b>{t.importance === 2 && <span className="tag ink" style={{ marginLeft: 6 }}>critique ×2</span>}</td>
                    <td><Grade grade={t.grade} score={t.score} /></td><td className="num">{fmtPct(t.rate)}</td>
                    <td><Reliability value={t.reliability} n={t.valid} /></td>
                    <td>{t.regression ? <span className="tag alert">régression : {t.regression.message}</span> : t.to_review ? <span className="tag warn">{t.to_review} à vérifier</span> : null}</td></tr>))}
                </tbody>
              </table>
            </Section>
          )}

          {s.kind === 'demo' && s.demo_traps && (
            <Section title="Pièges de la boutique" aside={<Link to="/avant-apres">Voir l'avant / après</Link>}>
              <div className="choice-list">
                {Object.entries(TRAPS).map(([k, label]) => (
                  <label key={k} className="choice">
                    <input type="checkbox" checked={!!s.demo_traps?.[k]} onChange={(e) => traps.mutate({ ...s.demo_traps!, [k]: e.target.checked })} />
                    <span><b>{label}</b></span><span className="tag">{s.demo_traps?.[k] ? 'actif' : 'retiré'}</span>
                  </label>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--s2)' }}>Les essais déjà lancés gardent les pièges qui étaient actifs au moment du lancement.</p>
            </Section>
          )}
        </>
      )}

      {tab === 'taches' && <TaskList tasks={tasks} siteId={id} />}
      {tab === 'essais' && (runs.data?.items.length ? <RunTable runs={runs.data.items} showSite={false} /> : <Empty title="Aucun essai sur ce site" />)}
      {tab === 'diagnostic' && <Diagnostic siteId={id} />}
      {tab === 'planifications' && (
        <>
          {s.schedules?.length ? (
            <table className="table">
              <thead><tr><th>Planification</th><th>Rythme</th><th>Prochain passage</th><th>Dernier état</th></tr></thead>
              <tbody>{s.schedules.map((p) => <tr key={p.id}><td><b>{p.name}</b></td><td>{p.description || p.cron}</td><td>{p.enabled ? fmtDateTime(p.next_run_at) : 'en pause'}</td><td className="muted">{p.last_fire_status || '—'}</td></tr>)}</tbody>
            </table>
          ) : <Empty title="Aucune planification" action={<Link className="btn" to={`/planifications?nouvelle=1&site=${id}`}>Planifier les tâches de ce site</Link>}>Programmez un passage régulier pour détecter les régressions après une mise en production.</Empty>}
          {(s.schedules?.length ?? 0) > 0 && <div style={{ marginTop: 'var(--s4)' }}><Note><Link to="/planifications">Gérer les planifications</Link></Note></div>}
        </>
      )}
    </>
  )
}
