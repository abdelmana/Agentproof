import { useSearchParams } from 'react-router-dom'

import { useAgents, useRuns, useSites } from '../api/hooks'
import { RunTable } from '../components/RunTable'
import { Empty, ErrorNote, Loading, PageHead } from '../components/ui'

const VERDICT_FILTERS = [
  { value: '', label: 'Tous les verdicts' },
  { value: 'reussi', label: 'Réussi' },
  { value: 'bloque_*', label: 'Bloqué (tous motifs)' },
  { value: 'fausse_reussite', label: 'Fausse réussite' },
  { value: 'a_verifier', label: 'À vérifier' },
  { value: 'limite_etapes', label: "Limite d'étapes" },
  { value: 'erreur_technique', label: 'Erreur technique' },
  { value: 'annule', label: 'Annulé' },
]

export default function Runs() {
  const [params, setParams] = useSearchParams()
  const num = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined)
  const filters = {
    site_id: num('site_id'), agent_id: num('agent_id'), task_id: num('task_id'),
    verdict: params.get('verdict') ?? undefined, status: params.get('status') ?? undefined,
    page: num('page') ?? 1, size: 50,
  }
  const sites = useSites()
  const agents = useAgents()
  const runs = useRuns(filters, true)
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v); else next.delete(k)
    if (k !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }
  const total = runs.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / 50))

  return (
    <>
      <PageHead title="Essais" sub="Chaque essai est une tâche confiée à un agent. Ouvrez-en un pour voir la vidéo, les pièces du juge et le diagnostic." />
      <div className="filters" role="group" aria-label="Filtres">
        <div className="field"><label htmlFor="r-site">Site</label>
          <select id="r-site" className="select" value={filters.site_id ?? ''} onChange={(e) => set('site_id', e.target.value)}>
            <option value="">Tous les sites</option>{sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-agent">Agent</label>
          <select id="r-agent" className="select" value={filters.agent_id ?? ''} onChange={(e) => set('agent_id', e.target.value)}>
            <option value="">Tous les agents</option>{agents.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-verdict">Verdict</label>
          <select id="r-verdict" className="select" value={filters.verdict ?? ''} onChange={(e) => set('verdict', e.target.value)}>
            {VERDICT_FILTERS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-status">État</label>
          <select id="r-status" className="select" value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">Tous</option><option value="queued">En file</option><option value="running">En cours</option>
            <option value="done">Terminé</option><option value="error">Erreur</option><option value="canceled">Annulé</option>
          </select></div>
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 'var(--fs-sm)', alignSelf: 'center' }}>{total} essai{total > 1 ? 's' : ''}</span>
      </div>
      <ErrorNote error={runs.error} />
      {runs.isLoading ? <Loading /> : runs.data?.items.length ? (
        <div className={runs.isFetching && !runs.isLoading ? '' : ''}>
          <RunTable runs={runs.data.items} />
          {pages > 1 && (
            <div className="row" style={{ marginTop: 'var(--s4)', justifyContent: 'flex-end' }}>
              <button className="btn small" disabled={filters.page <= 1} onClick={() => set('page', String(filters.page - 1))}>Précédent</button>
              <span className="muted num" style={{ fontSize: 'var(--fs-sm)' }}>Page {filters.page} / {pages}</span>
              <button className="btn small" disabled={filters.page >= pages} onClick={() => set('page', String(filters.page + 1))}>Suivant</button>
            </div>
          )}
        </div>
      ) : <Empty title="Aucun essai ne correspond">Changez les filtres, ou lancez un essai avec la touche N.</Empty>}
    </>
  )
}
