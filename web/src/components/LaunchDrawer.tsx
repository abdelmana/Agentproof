import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { ApiError, post } from '../api/client'
import { useAgents, useSites, useTasks } from '../api/hooks'
import type { Estimate, Launch } from '../api/types'
import { fmtUsd } from '../lib/format'
import { AgentPlate, Drawer, Note } from './ui'

interface Preset { siteId?: number; taskIds?: number[]; agentIds?: number[] }
const LaunchCtx = createContext<{ open: (p?: Preset) => void }>({ open: () => {} })
export const useLaunch = () => useContext(LaunchCtx)

export function LaunchProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<Preset | null>(null)
  const open = useCallback((p: Preset = {}) => setPreset(p), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setPreset({}) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <LaunchCtx.Provider value={{ open }}>
      {children}
      <Drawer open={preset !== null} onClose={() => setPreset(null)} title="Lancer un essai">
        {preset && <LaunchForm preset={preset} onDone={() => setPreset(null)} />}
      </Drawer>
    </LaunchCtx.Provider>
  )
}

function LaunchForm({ preset, onDone }: { preset: Preset; onDone: () => void }) {
  const sites = useSites()
  const agents = useAgents()
  const [siteId, setSiteId] = useState<number | undefined>(preset.siteId)
  const tasks = useTasks(siteId)
  const [taskIds, setTaskIds] = useState<number[]>(preset.taskIds ?? [])
  const [agentIds, setAgentIds] = useState<number[]>(preset.agentIds ?? [])
  const [runs, setRuns] = useState(1)
  const [confirm, setConfirm] = useState(false)
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [estError, setEstError] = useState<string>('')
  const navigate = useNavigate()
  const qc = useQueryClient()

  const enabledAgents = useMemo(() => agents.data?.filter((a) => a.enabled) ?? [], [agents.data])

  // Pré-sélection : premier site, agents par défaut de la tâche.
  useEffect(() => { if (!siteId && sites.data?.length) setSiteId(sites.data[0].id) }, [sites.data, siteId])
  useEffect(() => {
    if (!tasks.data) return
    if (!taskIds.length && tasks.data.length === 1) setTaskIds([tasks.data[0].id])
  }, [tasks.data, taskIds.length])
  useEffect(() => {
    if (agentIds.length || !tasks.data) return
    const fromTasks = tasks.data.filter((t) => taskIds.includes(t.id)).flatMap((t) => t.agent_ids)
    const ids = [...new Set(fromTasks)].filter((id) => enabledAgents.some((a) => a.id === id))
    if (ids.length) setAgentIds(ids)
    else if (enabledAgents.length) setAgentIds([enabledAgents[0].id])
  }, [tasks.data, taskIds, enabledAgents, agentIds.length])

  useEffect(() => {
    setEstimate(null); setEstError(''); setConfirm(false)
    if (!taskIds.length || !agentIds.length) return
    const t = setTimeout(() => {
      post<Estimate>('/launches/estimate', { task_ids: taskIds, agent_ids: agentIds, runs_per_pair: runs })
        .then(setEstimate).catch((e: Error) => setEstError(e.message))
    }, 200)
    return () => clearTimeout(t)
  }, [taskIds, agentIds, runs])

  const launch = useMutation({
    mutationFn: () => post<Launch>('/launches', { task_ids: taskIds, agent_ids: agentIds, runs_per_pair: runs, confirm_cost: confirm }),
    onSuccess: (l) => {
      qc.invalidateQueries({ queryKey: ['queue'] })
      qc.invalidateQueries({ queryKey: ['runs'] })
      onDone()
      navigate(l.first_run_id ? `/essais/${l.first_run_id}` : '/')
    },
  })

  const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const blocked = !estimate || estimate.problems.length > 0 || estimate.over_budget || (estimate.needs_confirmation && !confirm)
  const err = launch.error as ApiError | null

  return (
    <>
      <div className="field">
        <label htmlFor="l-site">Site</label>
        <select id="l-site" className="select" value={siteId ?? ''} onChange={(e) => { setSiteId(Number(e.target.value)); setTaskIds([]) }}>
          {sites.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Tâches</legend>
        {tasks.data?.length === 0 && <p className="muted">Ce site n'a pas encore de tâche.</p>}
        <div className="choice-list">
          {tasks.data?.map((t) => (
            <label key={t.id} className="choice">
              <input type="checkbox" checked={taskIds.includes(t.id)} onChange={() => setTaskIds(toggle(taskIds, t.id))} />
              <span><b>{t.name}</b><br /><span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{t.safety_label} · {t.max_steps ?? 'étapes par défaut'}{t.max_steps ? ' étapes max' : ''}</span></span>
              {t.problems?.length ? <span className="tag alert">à corriger</span> : <span />}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Agents</legend>
        <div className="choice-list">
          {enabledAgents.map((a) => {
            const pair = estimate?.pairs.find((p) => p.agent_id === a.id)
            return (
              <label key={a.id} className="choice">
                <input type="checkbox" checked={agentIds.includes(a.id)} onChange={() => setAgentIds(toggle(agentIds, a.id))} />
                <AgentPlate agent={a} />
                <span className="num muted" style={{ fontSize: 'var(--fs-xs)' }}>{pair ? `≈ ${fmtUsd(pair.likely)} / essai` : ''}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <div className="field">
        <span className="label" id="l-runs">Essais par agent</span>
        <div className="row">
          <div className="segmented" role="group" aria-labelledby="l-runs">
            {[1, 3, 5].map((n) => <button key={n} type="button" aria-pressed={runs === n} onClick={() => setRuns(n)}>{n}</button>)}
          </div>
          <span className="hint muted" style={{ fontSize: 'var(--fs-xs)' }}>3 pour un rapport client, 5 pour publier.</span>
        </div>
      </div>

      <div style={{ borderTop: '2px solid var(--rule)', paddingTop: 'var(--s4)', display: 'grid', gap: 'var(--s3)' }}>
        <div className="row" style={{ alignItems: 'baseline' }}>
          <span className="label">Coût estimé</span>
          <span className="spacer" />
          <span style={{ fontSize: 'var(--fs-2xl)', fontWeight: 650, fontStretch: '78%' }}>{estimate ? `≈ ${fmtUsd(estimate.likely_usd)}` : '—'}</span>
        </div>
        {estimate && (
          <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
            {estimate.runs} essai{estimate.runs > 1 ? 's' : ''} · pire cas {fmtUsd(estimate.worst_usd)} · reste aujourd'hui {fmtUsd(estimate.budget.remaining_today)} sur {fmtUsd(estimate.budget.daily_budget)}
            {estimate.pairs[0] && ` · ${estimate.pairs[0].basis}`}
          </p>
        )}
        {estError && <Note kind="alert">{estError}</Note>}
        {estimate?.problems.map((p) => <Note key={p.code + p.task} kind="alert"><b>{p.task}</b> : {p.message}</Note>)}
        {estimate?.over_budget && <Note kind="alert">Budget insuffisant pour cette campagne. Réduisez le nombre d'essais ou relevez le budget dans config.toml.</Note>}
        {estimate?.needs_confirmation && !estimate.over_budget && (
          <label className="check"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            Je confirme un coût estimé de {fmtUsd(estimate.likely_usd)}.</label>
        )}
        {err && <Note kind="alert">{err.message}</Note>}
        <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={blocked || launch.isPending} onClick={() => launch.mutate()}>
          <Play aria-hidden /> {launch.isPending ? 'Lancement…' : estimate ? `Lancer ${estimate.runs} essai${estimate.runs > 1 ? 's' : ''}` : 'Lancer'}
        </button>
      </div>
    </>
  )
}
