import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { del, patch, post } from '../api/client'
import { useAgents, useCatalog, useSite, useTask } from '../api/hooks'
import type { SafetyLevel, Task } from '../api/types'
import { useLaunch } from '../components/LaunchDrawer'
import { AgentPlate, ErrorNote, Loading, Note, PageHead, Section } from '../components/ui'

interface Form {
  name: string; template: string; start_url: string; instruction: string; test: { k: string; v: string }[]
  success_url_contains: string; success_text: string; safety_level: SafetyLevel; stop_point: string; importance: number
  max_steps: string; runs_per_agent: number; agent_ids: number[]; consent_by: string; consent_date: string
  consent_expires: string; own_email_ack: boolean
}

const DEFAULT_TEST = [{ k: 'Nom', v: 'Jean Test' }, { k: 'E-mail', v: 'jean.test@example.com' }]

function toForm(t: Task): Form {
  return {
    name: t.name, template: t.template, start_url: t.start_url, instruction: t.instruction,
    test: Object.entries(t.test_data).map(([k, v]) => ({ k, v })), success_url_contains: t.success_url_contains,
    success_text: t.success_text_contains.join('\n'), safety_level: t.safety_level, stop_point: t.stop_point,
    importance: t.importance, max_steps: t.max_steps ? String(t.max_steps) : '', runs_per_agent: t.runs_per_agent,
    agent_ids: t.agent_ids, consent_by: t.consent_by, consent_date: t.consent_date, consent_expires: t.consent_expires,
    own_email_ack: t.own_email_ack,
  }
}

export default function TaskEditor() {
  const params = useParams()
  const [search] = useSearchParams()
  const taskId = params.id ? Number(params.id) : null
  const existing = useTask(taskId)
  const siteId = existing.data?.site_id ?? Number(search.get('site'))
  const site = useSite(siteId)
  const catalog = useCatalog()
  const agents = useAgents()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { open } = useLaunch()
  const [f, setF] = useState<Form | null>(null)

  useEffect(() => {
    if (f) return
    if (taskId && existing.data) setF(toForm(existing.data))
    if (!taskId && site.data && agents.data) {
      setF({
        name: '', template: 'panier', start_url: site.data.kind === 'demo' ? '{demo_url}/index.html' : site.data.base_url,
        instruction: '', test: DEFAULT_TEST, success_url_contains: '', success_text: '', safety_level: 'lecture_seule',
        stop_point: '', importance: 1, max_steps: '20', runs_per_agent: 1,
        agent_ids: agents.data.filter((a) => a.enabled).map((a) => a.id).slice(0, 1),
        consent_by: '', consent_date: '', consent_expires: '', own_email_ack: false,
      })
    }
  }, [taskId, existing.data, site.data, agents.data, f])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => (p ? { ...p, [k]: v } : p))
  const third = site.data?.kind !== 'demo' && site.data?.ownership === 'tiers'

  const body = useMemo(() => f && ({
    site_id: siteId, name: f.name.trim(), template: f.template, start_url: f.start_url.trim(), instruction: f.instruction.trim(),
    test_data: Object.fromEntries(f.test.filter((r) => r.k.trim()).map((r) => [r.k.trim(), r.v])),
    success_url_contains: f.success_url_contains.trim(), success_text_contains: f.success_text.split('\n').map((s) => s.trim()).filter(Boolean),
    safety_level: f.safety_level, stop_point: f.stop_point, importance: f.importance,
    max_steps: f.max_steps ? Number(f.max_steps) : null, runs_per_agent: f.runs_per_agent, agent_ids: f.agent_ids,
    consent_by: f.consent_by, consent_date: f.consent_date, consent_expires: f.consent_expires, own_email_ack: f.own_email_ack,
  }), [f, siteId])

  const save = useMutation({
    mutationFn: async (andLaunch: boolean) => {
      const t = taskId ? await patch<Task>(`/tasks/${taskId}`, body) : await post<Task>('/tasks', body)
      return { t, andLaunch }
    },
    onSuccess: ({ t, andLaunch }) => {
      qc.invalidateQueries({ queryKey: ['site', siteId] }); qc.invalidateQueries({ queryKey: ['tasks'] }); qc.setQueryData(['task', t.id], t)
      if (t.problems?.length) { navigate(`/taches/${t.id}`, { replace: true }); return }
      navigate(`/sites/${siteId}?tab=taches`)
      if (andLaunch) open({ siteId, taskIds: [t.id], agentIds: t.agent_ids })
    },
  })
  const archive = useMutation({ mutationFn: () => del(`/tasks/${taskId}`), onSuccess: () => navigate(`/sites/${siteId}?tab=taches`) })

  if (!f || !catalog.data || !site.data) return <Loading />
  const cat = catalog.data
  const problems = existing.data?.problems ?? []
  const preview = [f.instruction.trim(),
    f.test.some((r) => r.k.trim()) ? `Données de test :\n${f.test.filter((r) => r.k.trim()).map((r) => `- ${r.k} : ${r.v}`).join('\n')}` : '',
    cat.safety_rules[f.safety_level], f.stop_point.trim() ? `Point d'arrêt : ${f.stop_point.trim()}` : ''].filter(Boolean).join('\n\n')
  const applyTemplate = (id: string) => {
    const t = cat.templates.find((x) => x.id === id)
    if (!t) return
    setF((p) => p && ({ ...p, template: id, safety_level: third && t.safety === 'transactionnel' ? 'jusqu_au_seuil' : t.safety,
      max_steps: String(t.max_steps), instruction: p.instruction && p.template !== id && !cat.templates.some((x) => x.instruction === p.instruction) ? p.instruction : t.instruction,
      name: p.name || t.label }))
  }
  const valid = f.name.trim() && f.start_url.trim() && f.instruction.trim().length >= 3 && f.agent_ids.length > 0

  return (
    <>
      <PageHead back={<Link to={`/sites/${siteId}?tab=taches`} className="row soft" style={{ gap: 4, textDecoration: 'none' }}><ArrowLeft size={14} aria-hidden /> {site.data.name}</Link>}
        title={taskId ? f.name || 'Tâche' : 'Nouvelle tâche'}
        sub="Décrivez l'objectif final en langage courant. L'agent reçoit cet objectif, les données de test et la règle de sécurité ; le juge vérifiera ensuite si l'objectif est réellement atteint." />

      {problems.map((p) => <div key={p.code} style={{ marginBottom: 'var(--s3)' }}><Note kind="alert">{p.message}</Note></div>)}

      <div className="grid-12">
        <div className="span-7" style={{ display: 'grid', gap: 'var(--s5)', alignContent: 'start' }}>
          <Section idx="1" title="Modèle de tâche">
            <div className="choice-list">
              {cat.templates.map((t) => (
                <label key={t.id} className="choice">
                  <input type="radio" name="tpl" checked={f.template === t.id} onChange={() => applyTemplate(t.id)} />
                  <span><b>{t.label}</b>{t.instruction && <span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>{t.instruction}</span>}</span>
                  <span className="tag">{cat.safety_levels[t.safety]}</span>
                </label>
              ))}
            </div>
          </Section>

          <Section idx="2" title="Objectif">
            <div className="form-grid">
              <div className="field" style={{ gridColumn: 'span 12' }}><label htmlFor="t-name">Nom de la tâche</label>
                <input id="t-name" className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex. Ajouter un casque au panier" /></div>
              <div className="field" style={{ gridColumn: 'span 12' }}><label htmlFor="t-url">URL de départ</label>
                <input id="t-url" className="input mono" value={f.start_url} onChange={(e) => set('start_url', e.target.value)} /></div>
              <div className="field" style={{ gridColumn: 'span 12' }}><label htmlFor="t-ins">Instruction pour l'agent</label>
                <textarea id="t-ins" className="textarea" value={f.instruction} onChange={(e) => set('instruction', e.target.value)} />
                <span className="hint">Remplacez les {'{repères}'} du modèle par vos valeurs. Écrivez le résultat attendu, pas le chemin à suivre.</span></div>
            </div>
          </Section>

          <Section idx="3" title="Données de test" aside={<span>Jamais de vraie adresse : utilisez @example.com</span>}>
            <div style={{ display: 'grid', gap: 'var(--s2)' }}>
              {f.test.map((r, i) => (
                <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
                  <input className="input" style={{ maxWidth: 200 }} aria-label="Nom du champ" value={r.k} onChange={(e) => set('test', f.test.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} />
                  <input className="input" aria-label={`Valeur de ${r.k}`} value={r.v} onChange={(e) => set('test', f.test.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} />
                  <button className="icon-btn" title="Retirer" onClick={() => set('test', f.test.filter((_, j) => j !== i))}><Trash2 aria-hidden /><span className="visually-hidden">Retirer</span></button>
                </div>
              ))}
              <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => set('test', [...f.test, { k: '', v: '' }])}><Plus aria-hidden /> Ajouter une donnée</button>
              {problems.some((p) => p.code === 'email_reel') && (
                <label className="check"><input type="checkbox" checked={f.own_email_ack} onChange={(e) => set('own_email_ack', e.target.checked)} />
                  Je confirme contrôler cette adresse : le site pourra y envoyer de vrais e-mails.</label>
              )}
            </div>
          </Section>

          <Section idx="4" title="Sécurité">
            <div className="choice-list">
              {(Object.keys(cat.safety_levels) as SafetyLevel[]).map((lvl) => (
                <label key={lvl} className="choice">
                  <input type="radio" name="safety" checked={f.safety_level === lvl} onChange={() => set('safety_level', lvl)} />
                  <span><b>{cat.safety_levels[lvl]}</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>{cat.safety_rules[lvl].split(' : ').slice(1).join(' : ')}</span></span>
                  {lvl === 'transactionnel' && third ? <span className="tag warn">accord écrit requis</span> : <span />}
                </label>
              ))}
            </div>
            {f.safety_level === 'transactionnel' && third && (
              <div className="form-grid" style={{ marginTop: 'var(--s4)' }}>
                <div className="field" style={{ gridColumn: 'span 6' }}><label htmlFor="c-by">Accord donné par</label><input id="c-by" className="input" value={f.consent_by} onChange={(e) => set('consent_by', e.target.value)} placeholder="Nom, fonction" /></div>
                <div className="field" style={{ gridColumn: 'span 3' }}><label htmlFor="c-date">Date</label><input id="c-date" type="date" className="input" value={f.consent_date} onChange={(e) => set('consent_date', e.target.value)} /></div>
                <div className="field" style={{ gridColumn: 'span 3' }}><label htmlFor="c-exp">Expire le</label><input id="c-exp" type="date" className="input" value={f.consent_expires} onChange={(e) => set('consent_expires', e.target.value)} /></div>
              </div>
            )}
            <div className="field" style={{ marginTop: 'var(--s4)' }}><label htmlFor="t-stop">Point d'arrêt (facultatif)</label>
              <input id="t-stop" className="input" value={f.stop_point} onChange={(e) => set('stop_point', e.target.value)} placeholder="Ex. ne jamais cliquer sur « Payer »" /></div>
          </Section>

          <Section idx="5" title="Agents et répétitions">
            <div className="choice-list">
              {agents.data?.filter((a) => a.enabled || f.agent_ids.includes(a.id)).map((a) => (
                <label key={a.id} className="choice">
                  <input type="checkbox" checked={f.agent_ids.includes(a.id)} onChange={() => set('agent_ids', f.agent_ids.includes(a.id) ? f.agent_ids.filter((x) => x !== a.id) : [...f.agent_ids, a.id])} />
                  <AgentPlate agent={a} /><span className="muted num" style={{ fontSize: 'var(--fs-xs)' }}>{a.price_in}/{a.price_out} $ par M tokens</span>
                </label>
              ))}
            </div>
            <div className="form-grid" style={{ marginTop: 'var(--s4)' }}>
              <div className="field" style={{ gridColumn: 'span 4' }}><span className="label" id="t-runs">Essais par agent</span>
                <div className="segmented" role="group" aria-labelledby="t-runs">{[1, 3, 5].map((n) => <button key={n} type="button" aria-pressed={f.runs_per_agent === n} onClick={() => set('runs_per_agent', n)}>{n}</button>)}</div>
                <span className="hint">3 = rapport client · 5 = baromètre</span></div>
              <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="t-max">Étapes maximum</label>
                <input id="t-max" type="number" min={3} max={60} className="input" value={f.max_steps} placeholder="25 par défaut" onChange={(e) => set('max_steps', e.target.value)} /></div>
              <div className="field" style={{ gridColumn: 'span 4' }}><span className="label" id="t-imp">Importance</span>
                <div className="segmented" role="group" aria-labelledby="t-imp">
                  <button type="button" aria-pressed={f.importance === 1} onClick={() => set('importance', 1)}>Normale</button>
                  <button type="button" aria-pressed={f.importance === 2} onClick={() => set('importance', 2)}>Critique ×2</button>
                </div></div>
            </div>
          </Section>

          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Critères fixes (facultatif, contre-vérification du juge)</summary>
            <div className="form-grid" style={{ marginTop: 'var(--s4)' }}>
              <div className="field" style={{ gridColumn: 'span 12' }}><label htmlFor="t-su">L'URL finale contient</label><input id="t-su" className="input mono" value={f.success_url_contains} onChange={(e) => set('success_url_contains', e.target.value)} /></div>
              <div className="field" style={{ gridColumn: 'span 12' }}><label htmlFor="t-st">La page finale contient (une ligne par texte)</label><textarea id="t-st" className="textarea" value={f.success_text} onChange={(e) => set('success_text', e.target.value)} /></div>
            </div>
          </details>
        </div>

        <aside className="span-5" style={{ position: 'sticky', top: 80, alignSelf: 'start', display: 'grid', gap: 'var(--s4)' }}>
          <div style={{ borderTop: '2px solid var(--rule)', paddingTop: 'var(--s3)' }}>
            <h2 className="sub-head">Instruction envoyée à l'agent</h2>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--mono)', fontSize: 12, lineHeight: 1.55, background: 'var(--paper-2)', padding: 'var(--s4)', margin: 0, maxHeight: '52vh', overflow: 'auto' }}>{preview || '—'}</pre>
          </div>
          <ErrorNote error={save.error} />
          <div className="row">
            <button className="btn primary" disabled={!valid || save.isPending} onClick={() => save.mutate(true)}>Enregistrer et lancer</button>
            <button className="btn" disabled={!valid || save.isPending} onClick={() => save.mutate(false)}>Enregistrer</button>
            {taskId && <button className="btn ghost" onClick={() => { if (confirm('Archiver cette tâche ? Ses essais restent consultables.')) archive.mutate() }}>Archiver</button>}
          </div>
          {!f.agent_ids.length && <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Choisissez au moins un agent.</p>}
        </aside>
      </div>
    </>
  )
}
