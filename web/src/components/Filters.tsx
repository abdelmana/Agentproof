import { useSearchParams } from 'react-router-dom'

import { useAgents, useSites, type StatFilters } from '../api/hooks'

const PERIODS = [
  { days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 0, label: 'All' },
]

/** Filters read from and written to the URL: the view stays shareable. */
export function useStatFilters(defaults: Partial<StatFilters> = {}): [StatFilters, (patch: Partial<StatFilters>) => void] {
  const [params, setParams] = useSearchParams()
  const num = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined)
  const f: StatFilters = {
    days: params.has('days') ? Number(params.get('days')) : defaults.days ?? 30,
    site_id: num('site_id') ?? defaults.site_id,
    agent_id: num('agent_id'),
    task_id: num('task_id'),
    exclude_demo: params.get('exclude_demo') === '1',
  }
  const set = (patch: Partial<StatFilters>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null || v === false) next.delete(k)
      else next.set(k, v === true ? '1' : String(v))
    }
    setParams(next, { replace: true })
  }
  return [f, set]
}

export function FilterBar({ f, set, site = true, agent = true }: {
  f: StatFilters; set: (p: Partial<StatFilters>) => void; site?: boolean; agent?: boolean
}) {
  const sites = useSites()
  const agents = useAgents()
  return (
    <div className="filters" role="group" aria-label="Filters">
      <div className="field">
        <span className="label" id="period-l">Period</span>
        <div className="segmented" role="group" aria-labelledby="period-l">
          {PERIODS.map((p) => (
            <button key={p.days} type="button" aria-pressed={f.days === p.days} onClick={() => set({ days: p.days })}>{p.label}</button>
          ))}
        </div>
      </div>
      {site && (
        <div className="field">
          <label htmlFor="f-site">Site</label>
          <select id="f-site" className="select" value={f.site_id ?? ''} onChange={(e) => set({ site_id: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">All sites</option>
            {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}
      {agent && (
        <div className="field">
          <label htmlFor="f-agent">Agent</label>
          <select id="f-agent" className="select" value={f.agent_id ?? ''} onChange={(e) => set({ agent_id: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">All agents</option>
            {agents.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      )}
      <label className="check" style={{ alignSelf: 'center', marginTop: 18 }}>
        <input type="checkbox" checked={!!f.exclude_demo} onChange={(e) => set({ exclude_demo: e.target.checked })} />
        Exclude the demo shop
      </label>
    </div>
  )
}
