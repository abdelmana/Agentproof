import { useSearchParams } from 'react-router-dom'

import { useAgents, useRuns, useSites } from '../api/hooks'
import { RunTable } from '../components/RunTable'
import { Empty, ErrorNote, Loading, PageHead } from '../components/ui'

const VERDICT_FILTERS = [
  { value: '', label: 'All verdicts' },
  { value: 'reussi', label: 'Success' },
  { value: 'bloque_*', label: 'Blocked (all causes)' },
  { value: 'fausse_reussite', label: 'False success' },
  { value: 'a_verifier', label: 'Needs review' },
  { value: 'limite_etapes', label: 'Step limit reached' },
  { value: 'erreur_technique', label: 'Technical error' },
  { value: 'annule', label: 'Cancelled' },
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
      <PageHead title="Runs" sub="Each run is a task given to an agent. Open one to see the video, the judge's exhibits and the diagnostics." />
      <div className="filters" role="group" aria-label="Filters">
        <div className="field"><label htmlFor="r-site">Site</label>
          <select id="r-site" className="select" value={filters.site_id ?? ''} onChange={(e) => set('site_id', e.target.value)}>
            <option value="">All sites</option>{sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-agent">Agent</label>
          <select id="r-agent" className="select" value={filters.agent_id ?? ''} onChange={(e) => set('agent_id', e.target.value)}>
            <option value="">All agents</option>{agents.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-verdict">Verdict</label>
          <select id="r-verdict" className="select" value={filters.verdict ?? ''} onChange={(e) => set('verdict', e.target.value)}>
            {VERDICT_FILTERS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </select></div>
        <div className="field"><label htmlFor="r-status">Status</label>
          <select id="r-status" className="select" value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">All</option><option value="queued">Queued</option><option value="running">Running</option>
            <option value="done">Done</option><option value="error">Error</option><option value="canceled">Cancelled</option>
          </select></div>
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 'var(--fs-sm)', alignSelf: 'center' }}>{total} run{total === 1 ? '' : 's'}</span>
      </div>
      <ErrorNote error={runs.error} />
      {runs.isLoading ? <Loading /> : runs.data?.items.length ? (
        <div className={runs.isFetching && !runs.isLoading ? '' : ''}>
          <RunTable runs={runs.data.items} />
          {pages > 1 && (
            <div className="row" style={{ marginTop: 'var(--s4)', justifyContent: 'flex-end' }}>
              <button className="btn small" disabled={filters.page <= 1} onClick={() => set('page', String(filters.page - 1))}>Previous</button>
              <span className="muted num" style={{ fontSize: 'var(--fs-sm)' }}>Page {filters.page} / {pages}</span>
              <button className="btn small" disabled={filters.page >= pages} onClick={() => set('page', String(filters.page + 1))}>Next</button>
            </div>
          )}
        </div>
      ) : <Empty title="No matching runs">Change the filters, or launch a run with the N key.</Empty>}
    </>
  )
}
