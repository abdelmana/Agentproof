import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { del, get, patch, post, qs } from '../api/client'
import { useAgents, useCatalog, useSchedules, useTasks } from '../api/hooks'
import type { Schedule } from '../api/types'
import { AgentPlate, Drawer, Empty, ErrorNote, Loading, Note, PageHead } from '../components/ui'
import { capitalize, fmtAgo, fmtDateTime, fmtFull, fmtUsd } from '../lib/format'

interface Preview { valid: boolean; error?: string; description?: string; next?: string[]; monthly?: Schedule['monthly'] }

function ScheduleForm({ initial, siteId, onDone }: { initial?: Schedule; siteId?: number; onDone: () => void }) {
  const catalog = useCatalog()
  const tasks = useTasks()
  const agents = useAgents()
  const qc = useQueryClient()
  const [name, setName] = useState(initial?.name ?? '')
  const [cron, setCron] = useState(initial?.cron ?? '0 3 * * *')
  const [custom, setCustom] = useState(false)
  const [taskIds, setTaskIds] = useState<number[]>(initial?.task_ids ?? [])
  const [agentIds, setAgentIds] = useState<number[]>(initial?.agent_ids ?? [])
  const [runs, setRuns] = useState(initial?.runs_per_pair ?? 1)
  const [preview, setPreview] = useState<Preview | null>(null)

  useEffect(() => {
    if (initial || !tasks.data || taskIds.length) return
    const ids = tasks.data.filter((t) => !siteId || t.site_id === siteId).map((t) => t.id)
    setTaskIds(ids)
  }, [tasks.data, siteId, initial, taskIds.length])
  useEffect(() => {
    if (initial || !agents.data || agentIds.length) return
    const first = agents.data.find((a) => a.enabled)
    if (first) setAgentIds([first.id])
  }, [agents.data, initial, agentIds.length])
  useEffect(() => {
    if (catalog.data && initial && !catalog.data.cron_presets.some((p) => p.cron === initial.cron)) setCustom(true)
  }, [catalog.data, initial])
  useEffect(() => {
    const t = setTimeout(() => {
      get<Preview>(`/schedules/preview${qs({ cron, task_ids: taskIds, agent_ids: agentIds, runs_per_pair: runs })}`).then(setPreview).catch(() => setPreview(null))
    }, 250)
    return () => clearTimeout(t)
  }, [cron, taskIds, agentIds, runs])

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name || preview?.description || 'Planification', cron, task_ids: taskIds, agent_ids: agentIds, runs_per_pair: runs }
      return initial ? patch(`/schedules/${initial.id}`, body) : post('/schedules', body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['schedules'] }); onDone() },
  })
  const bySite = useMemo(() => {
    const m = new Map<string, NonNullable<typeof tasks.data>>()
    for (const t of tasks.data ?? []) m.set(t.site ?? '', [...(m.get(t.site ?? '') ?? []), t])
    return [...m.entries()]
  }, [tasks.data])
  const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  return (
    <>
      <div className="field"><label htmlFor="p-name">Nom</label>
        <input id="p-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={preview?.description ?? 'Ex. Contrôle quotidien'} /></div>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Rythme</legend>
        <div className="choice-list">
          {catalog.data?.cron_presets.map((p) => (
            <label key={p.cron} className="choice"><input type="radio" name="cron" checked={!custom && cron === p.cron} onChange={() => { setCustom(false); setCron(p.cron) }} />
              <span><b>{p.label}</b></span><code className="muted">{p.cron}</code></label>
          ))}
          <label className="choice"><input type="radio" name="cron" checked={custom} onChange={() => setCustom(true)} />
            <span><b>Personnalisé</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>minute heure jour mois jour-de-semaine</span></span><span /></label>
        </div>
        {custom && (
          <div className={`field ${preview && !preview.valid ? 'error' : ''}`} style={{ marginTop: 'var(--s3)' }}>
            <input className="input mono" aria-label="Expression cron" value={cron} onChange={(e) => setCron(e.target.value)} />
            {preview && !preview.valid && <span className="err">{preview.error}</span>}
          </div>
        )}
        {preview?.valid && (
          <div style={{ marginTop: 'var(--s3)', fontSize: 'var(--fs-sm)' }}>
            <p><b>{preview.description}</b> <span className="muted">· fuseau Europe/Paris</span></p>
            <ol style={{ margin: 'var(--s2) 0 0', paddingLeft: 18 }} className="soft">{preview.next?.map((n) => <li key={n}>{capitalize(fmtFull(n))}</li>)}</ol>
          </div>
        )}
      </fieldset>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Tâches</legend>
        {bySite.map(([site, list]) => (
          <div key={site} style={{ marginBottom: 'var(--s3)' }}>
            <div className="muted" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, marginBottom: 4 }}>{site}</div>
            <div className="choice-list">{list.map((t) => (
              <label key={t.id} className="choice"><input type="checkbox" checked={taskIds.includes(t.id)} onChange={() => setTaskIds(toggle(taskIds, t.id))} />
                <span><b>{t.name}</b></span><span className="tag">{t.safety_label}</span></label>))}</div>
          </div>
        ))}
      </fieldset>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Agents</legend>
        <div className="choice-list">{agents.data?.filter((a) => a.enabled).map((a) => (
          <label key={a.id} className="choice"><input type="checkbox" checked={agentIds.includes(a.id)} onChange={() => setAgentIds(toggle(agentIds, a.id))} />
            <AgentPlate agent={a} /><span /></label>))}</div>
      </fieldset>

      <div className="field"><span className="label" id="p-runs">Essais par agent à chaque passage</span>
        <div className="segmented" role="group" aria-labelledby="p-runs">{[1, 3, 5].map((n) => <button key={n} type="button" aria-pressed={runs === n} onClick={() => setRuns(n)}>{n}</button>)}</div></div>

      {preview?.monthly && (
        <div style={{ borderTop: '2px solid var(--rule)', paddingTop: 'var(--s3)' }}>
          <div className="row" style={{ alignItems: 'baseline' }}><span className="label">Coût mensuel estimé</span><span className="spacer" />
            <span style={{ fontSize: 'var(--fs-2xl)', fontWeight: 650, fontStretch: '78%' }}>≈ {fmtUsd(preview.monthly.monthly_cost)}</span></div>
          <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{preview.monthly.fires_per_month} passages × {preview.monthly.runs_per_fire} essais ≈ {preview.monthly.monthly_runs} essais / 30 jours · {fmtUsd(preview.monthly.cost_per_fire)} par passage</p>
        </div>
      )}
      <Note>Garde-fous : un passage est ignoré si le précédent n'est pas terminé ou si le budget du jour est atteint ; la planification se met en pause après 3 erreurs techniques ou 3 CAPTCHA de suite sur un site tiers.</Note>
      <ErrorNote error={save.error} />
      <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={!taskIds.length || !agentIds.length || (preview ? !preview.valid : true) || save.isPending} onClick={() => save.mutate()}>
        {initial ? 'Enregistrer' : 'Créer la planification'}
      </button>
    </>
  )
}

export default function Schedules() {
  const schedules = useSchedules()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Schedule | null>(null)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const creating = params.get('nouvelle') === '1'
  const siteId = params.get('site') ? Number(params.get('site')) : undefined
  const refresh = () => qc.invalidateQueries({ queryKey: ['schedules'] })
  const toggle = useMutation({ mutationFn: (id: number) => post(`/schedules/${id}/toggle`), onSuccess: refresh })
  const runNow = useMutation({ mutationFn: (id: number) => post<{ launch_id: number | null; status: string }>(`/schedules/${id}/run-now`), onSuccess: (r) => { refresh(); qc.invalidateQueries({ queryKey: ['queue'] }); if (r.launch_id) navigate('/') } })
  const remove = useMutation({ mutationFn: (id: number) => del(`/schedules/${id}`), onSuccess: refresh })

  return (
    <>
      <PageHead title="Planifications" sub="Rejouez des tâches à intervalle régulier pour détecter les régressions. Les heures sont celles de Paris."
        actions={<button className="btn primary" onClick={() => setParams({ nouvelle: '1' })}><Plus aria-hidden /> Nouvelle planification</button>} />
      <ErrorNote error={runNow.error} />
      {runNow.data && !runNow.data.launch_id && <div style={{ marginBottom: 'var(--s3)' }}><Note kind="warn">{runNow.data.status}</Note></div>}
      {schedules.isLoading ? <Loading /> : !schedules.data?.length ? (
        <Empty title="Aucune planification" action={<button className="btn primary" onClick={() => setParams({ nouvelle: '1' })}>Planifier des tâches</button>}>Exemple : chaque nuit à 3 h, rejouer le tunnel d'achat avec deux agents.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Planification</th><th>Rythme</th><th>Contenu</th><th>Prochain passage</th><th>Dernier passage</th><th className="num">Coût / mois</th><th /></tr></thead>
            <tbody>{schedules.data.map((s) => (
              <tr key={s.id} style={{ opacity: s.enabled ? 1 : 0.6 }}>
                <td><b>{s.name}</b>{s.paused_reason && <div style={{ marginTop: 4 }}><span className="tag alert">en pause</span> <span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{s.paused_reason}</span></div>}</td>
                <td>{s.description}<div className="mono muted" style={{ fontSize: 11 }}>{s.cron}</div></td>
                <td style={{ fontSize: 'var(--fs-xs)' }}>{s.tasks?.map((t) => `${t.site} · ${t.name}`).join(', ')}<div className="muted">{s.agents?.map((a) => a.name).join(', ')} · ×{s.runs_per_pair}</div></td>
                <td>{s.enabled && !s.paused_reason ? fmtDateTime(s.next_run_at) : <span className="muted">désactivée</span>}</td>
                <td className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{s.last_fired_at ? `${fmtAgo(s.last_fired_at)} · ${s.last_fire_status}` : 'jamais'}</td>
                <td className="num">{s.monthly ? fmtUsd(s.monthly.monthly_cost) : '—'}</td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <label className="check" style={{ display: 'inline-flex', marginRight: 8 }}><input type="checkbox" checked={s.enabled} onChange={() => toggle.mutate(s.id)} /> active</label>
                  <button className="icon-btn" title="Lancer maintenant" onClick={() => runNow.mutate(s.id)}><Play aria-hidden /><span className="visually-hidden">Lancer maintenant</span></button>
                  <button className="icon-btn" title="Modifier" onClick={() => setEditing(s)}><Pencil aria-hidden /><span className="visually-hidden">Modifier</span></button>
                  <button className="icon-btn" title="Supprimer" onClick={() => { if (confirm(`Supprimer « ${s.name} » ?`)) remove.mutate(s.id) }}><Trash2 aria-hidden /><span className="visually-hidden">Supprimer</span></button>
                </td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}
      <Drawer open={creating || editing !== null} onClose={() => { setEditing(null); setParams({}) }} title={editing ? 'Modifier la planification' : 'Nouvelle planification'}>
        {(creating || editing) && <ScheduleForm key={editing?.id ?? 'new'} initial={editing ?? undefined} siteId={siteId} onDone={() => { setEditing(null); setParams({}) }} />}
      </Drawer>
    </>
  )
}
