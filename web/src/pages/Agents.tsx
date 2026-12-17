import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { patch, post } from '../api/client'
import { useAgents, useProviderModels, useProviders } from '../api/hooks'
import type { Agent } from '../api/types'
import { Drawer, Empty, ErrorNote, Loading, Note, PageHead, Reliability } from '../components/ui'
import { fmtPct, fmtUsd } from '../lib/format'

const PROVIDER_HINT: Record<string, string> = {
  bedrock: 'AWS Bedrock (API Converse) : Claude, Amazon Nova, Llama, Mistral…',
  anthropic: 'API Anthropic directe (SDK officiel).',
  openai: 'API OpenAI (SDK officiel).',
  openai_compatible: 'Point d’accès compatible OpenAI : Mistral, Gemini, Groq, OpenRouter, Ollama local…',
}

function AgentForm({ initial, onDone }: { initial?: Agent; onDone: () => void }) {
  const providers = useProviders()
  const [providerId, setProviderId] = useState(initial?.provider ?? '')
  const current = providers.data?.find((p) => p.id === providerId)
  useEffect(() => {
    if (!providerId && providers.data?.length) setProviderId((providers.data.find((p) => p.default) ?? providers.data[0]).id)
  }, [providers.data, providerId])
  const models = useProviderModels(providerId)
  const qc = useQueryClient()
  const [name, setName] = useState(initial?.name ?? '')
  const [modelId, setModelId] = useState(initial?.model_id ?? '')
  const [screenshot, setScreenshot] = useState(initial?.screenshot ?? true)
  const [maxTokens, setMaxTokens] = useState(initial?.max_tokens ?? 1024)
  const [priceIn, setPriceIn] = useState(String(initial?.price_in ?? 3))
  const [priceOut, setPriceOut] = useState(String(initial?.price_out ?? 15))
  const [filter, setFilter] = useState('')
  const list = useMemo(() => (models.data ?? []).filter((m) => `${m.vendor} ${m.name} ${m.id}`.toLowerCase().includes(filter.toLowerCase())), [models.data, filter])
  const save = useMutation({
    mutationFn: () => {
      const body = { name, provider: providerId, model_id: modelId, screenshot, max_tokens: maxTokens, price_in: Number(priceIn), price_out: Number(priceOut) }
      return initial ? patch(`/agents/${initial.id}`, body) : post('/agents', body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agents'] }); onDone() },
  })
  return (
    <>
      <div className="field"><label htmlFor="a-name">Nom de l'agent</label>
        <input id="a-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Llama 4 (vision)" /></div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Fournisseur</legend>
        <div className="choice-list">
          {providers.data?.map((p) => (
            <label key={p.id} className="choice">
              <input type="radio" name="provider" checked={providerId === p.id} onChange={() => { setProviderId(p.id); setFilter('') }} />
              <span><b>{p.label}</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>{PROVIDER_HINT[p.type]}</span></span>
              <span className={`tag ${p.ok ? 'ink' : 'warn'}`} title={p.detail}>{p.ok ? 'prêt' : 'à configurer'}</span>
            </label>
          ))}
        </div>
        {current && !current.ok && <span className="err">{current.detail} — déclarez la clé dans le fichier .env puis redémarrez le portail.</span>}
        <span className="hint">Les fournisseurs se déclarent dans config.toml ([providers.&lt;nom&gt;]) ; les clés API dans .env, jamais dans le portail.</span>
      </fieldset>
      <div className="field">
        <label htmlFor="a-filter">Modèle</label>
        <input id="a-filter" className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer le catalogue du fournisseur…" />
        {models.isLoading && <span className="hint">Lecture du catalogue…</span>}
        {models.error && <span className="err">{(models.error as Error).message} — saisissez l'identifiant ci-dessous.</span>}
        {list.length > 0 && (
          <div className="choice-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
            {list.slice(0, 80).map((m) => (
              <label key={m.id} className="choice"><input type="radio" name="model" checked={modelId === m.id} onChange={() => { setModelId(m.id); if (!name) setName(m.name) }} />
                <span><b>{m.name}</b><span className="mono muted" style={{ display: 'block', fontSize: 11 }}>{m.id}</span></span><span className="tag">{m.vendor}</span></label>
            ))}
          </div>
        )}
        <input className="input mono" aria-label="Identifiant du modèle" value={modelId} onChange={(e) => setModelId(e.target.value)} placeholder={current?.type === 'anthropic' ? 'claude-sonnet-5-5' : current?.type === 'bedrock' ? 'us.anthropic.claude-sonnet-5-5' : 'identifiant du modèle'} />
        <span className="hint">L'agent pilote le navigateur avec des outils : le modèle doit accepter l'appel d'outils (function calling) et, en mode vision, les images.</span>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Perception</legend>
        <div className="choice-list">
          <label className="choice"><input type="radio" name="perc" checked={screenshot} onChange={() => setScreenshot(true)} /><span><b>Vision</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>Capture d'écran + liste des éléments, comme un agent navigateur grand public.</span></span><span /></label>
          <label className="choice"><input type="radio" name="perc" checked={!screenshot} onChange={() => setScreenshot(false)} /><span><b>Texte seul</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>Uniquement l'arbre des éléments : révèle les éléments sans nom accessible.</span></span><span /></label>
        </div>
      </fieldset>
      <div className="form-grid">
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-tok">Tokens max / réponse</label><input id="a-tok" type="number" className="input" value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} /></div>
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-pin">$ / M tokens entrée</label><input id="a-pin" type="number" step="0.01" className="input" value={priceIn} onChange={(e) => setPriceIn(e.target.value)} /></div>
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-pout">$ / M tokens sortie</label><input id="a-pout" type="number" step="0.01" className="input" value={priceOut} onChange={(e) => setPriceOut(e.target.value)} /></div>
      </div>
      <Note>Les tarifs servent uniquement à estimer les coûts. Vérifiez le tarif Bedrock en vigueur.</Note>
      <ErrorNote error={save.error} />
      <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={!name || !modelId || !providerId || save.isPending} onClick={() => save.mutate()}>{initial ? 'Enregistrer' : "Ajouter l'agent"}</button>
    </>
  )
}

export default function Agents() {
  const agents = useAgents()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Agent | 'new' | null>(null)
  const [tests, setTests] = useState<Record<number, string>>({})
  const toggle = useMutation({ mutationFn: (a: Agent) => patch(`/agents/${a.id}`, { enabled: !a.enabled }), onSuccess: () => qc.invalidateQueries({ queryKey: ['agents'] }) })
  const test = useMutation({
    mutationFn: (a: Agent) => post<{ ok: boolean; reply?: string; latency_s?: number; error?: string }>(`/agents/${a.id}/test`).then((r) => ({ a, r })),
    onMutate: (a) => setTests((t) => ({ ...t, [a.id]: 'Test en cours…' })),
    onSuccess: ({ a, r }) => setTests((t) => ({ ...t, [a.id]: r.ok ? `Répond en ${r.latency_s} s` : r.error ?? 'Échec' })),
  })
  return (
    <>
      <PageHead title="Agents" sub="Un agent = un modèle + un mode de perception. Comparez-les sur les mêmes tâches pour savoir qui réussit, où, et à quel coût."
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus aria-hidden /> Ajouter un agent</button>} />
      {agents.isLoading ? <Loading /> : !agents.data?.length ? <Empty title="Aucun agent" /> : (
        <div style={{ borderTop: '1px solid var(--rule)' }}>
          {agents.data.map((a) => (
            <article key={a.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) repeat(3, minmax(0, 0.6fr)) auto', gap: 'var(--s5)', alignItems: 'start', padding: 'var(--s4) 0', borderBottom: '1px solid var(--rule-2)', opacity: a.enabled ? 1 : 0.55 }}>
              <div>
                <h2 style={{ fontSize: 'var(--fs-xl)', fontWeight: 650, fontStretch: '85%' }}>{a.name}</h2>
                <div className="mono muted" style={{ fontSize: 12 }}>{a.provider} · {a.model_id}</div>
                <div className="row" style={{ marginTop: 6 }}><span className="tag ink">{a.perception}</span>{!a.enabled && <span className="tag">désactivé</span>}{tests[a.id] && <span className="tag">{tests[a.id]}</span>}</div>
              </div>
              <div><div className="label">Réussite (90 j)</div><div style={{ fontSize: 'var(--fs-2xl)', fontWeight: 650, fontStretch: '78%' }}>{fmtPct(a.stats?.rate)}</div>{a.stats && <Reliability value={a.stats.reliability} n={a.stats.valid} />}</div>
              <div><div className="label">Coût par réussite</div><div className="num" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{fmtUsd(a.stats?.cost_per_success)}</div><div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{a.price_in}/{a.price_out} $ par M tokens</div></div>
              <div><div className="label">Médiane d'étapes</div><div className="num" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{a.stats?.median_steps ?? '—'}</div></div>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="btn small" onClick={() => test.mutate(a)}><Zap aria-hidden /> Tester</button>
                <button className="btn small" onClick={() => toggle.mutate(a)}>{a.enabled ? 'Désactiver' : 'Activer'}</button>
                <button className="icon-btn" title="Modifier" onClick={() => setEditing(a)}><Pencil aria-hidden /><span className="visually-hidden">Modifier</span></button>
              </div>
            </article>
          ))}
        </div>
      )}
      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Ajouter un agent' : 'Modifier l’agent'}>
        {editing && <AgentForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Drawer>
    </>
  )
}
