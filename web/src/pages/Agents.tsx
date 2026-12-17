import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { patch, post } from '../api/client'
import { useAgents, useProviderModels, useProviders } from '../api/hooks'
import type { Agent } from '../api/types'
import { Drawer, Empty, ErrorNote, Loading, Note, PageHead, Reliability } from '../components/ui'
import { fmtPct, fmtUsd } from '../lib/format'

const PROVIDER_HINT: Record<string, string> = {
  bedrock: 'AWS Bedrock (Converse API): Claude, Amazon Nova, Llama, Mistral…',
  anthropic: 'Direct Anthropic API (official SDK).',
  openai: 'OpenAI API (official SDK).',
  openai_compatible: 'OpenAI-compatible endpoint: Mistral, Gemini, Groq, OpenRouter, local Ollama…',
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
      <div className="field"><label htmlFor="a-name">Agent name</label>
        <input id="a-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Llama 4 (vision)" /></div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Provider</legend>
        <div className="choice-list">
          {providers.data?.map((p) => (
            <label key={p.id} className="choice">
              <input type="radio" name="provider" checked={providerId === p.id} onChange={() => { setProviderId(p.id); setFilter('') }} />
              <span><b>{p.label}</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>{PROVIDER_HINT[p.type]}</span></span>
              <span className={`tag ${p.ok ? 'ink' : 'warn'}`} title={p.detail}>{p.ok ? 'ready' : 'needs setup'}</span>
            </label>
          ))}
        </div>
        {current && !current.ok && <span className="err">{current.detail} — add the key to the .env file, then restart the portal.</span>}
        <span className="hint">Providers are declared in config.toml ([providers.&lt;name&gt;]); API keys go in .env, never in the portal.</span>
      </fieldset>
      <div className="field">
        <label htmlFor="a-filter">Model</label>
        <input id="a-filter" className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter the provider catalog…" />
        {models.isLoading && <span className="hint">Loading the catalog…</span>}
        {models.error && <span className="err">{(models.error as Error).message} — enter the model ID below.</span>}
        {list.length > 0 && (
          <div className="choice-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
            {list.slice(0, 80).map((m) => (
              <label key={m.id} className="choice"><input type="radio" name="model" checked={modelId === m.id} onChange={() => { setModelId(m.id); if (!name) setName(m.name) }} />
                <span><b>{m.name}</b><span className="mono muted" style={{ display: 'block', fontSize: 11 }}>{m.id}</span></span><span className="tag">{m.vendor}</span></label>
            ))}
          </div>
        )}
        <input className="input mono" aria-label="Model ID" value={modelId} onChange={(e) => setModelId(e.target.value)} placeholder={current?.type === 'anthropic' ? 'claude-sonnet-5-5' : current?.type === 'bedrock' ? 'us.anthropic.claude-sonnet-5-5' : 'model ID'} />
        <span className="hint">The agent drives the browser through tools: the model must support tool calling (function calling) and, in vision mode, images.</span>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Perception</legend>
        <div className="choice-list">
          <label className="choice"><input type="radio" name="perc" checked={screenshot} onChange={() => setScreenshot(true)} /><span><b>Vision</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>Screenshot + list of elements, like a consumer browser agent.</span></span><span /></label>
          <label className="choice"><input type="radio" name="perc" checked={!screenshot} onChange={() => setScreenshot(false)} /><span><b>Text only</b><span className="muted" style={{ display: 'block', fontSize: 'var(--fs-xs)' }}>Element tree only: reveals elements without an accessible name.</span></span><span /></label>
        </div>
      </fieldset>
      <div className="form-grid">
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-tok">Max tokens / response</label><input id="a-tok" type="number" className="input" value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} /></div>
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-pin">$ / M input tokens</label><input id="a-pin" type="number" step="0.01" className="input" value={priceIn} onChange={(e) => setPriceIn(e.target.value)} /></div>
        <div className="field" style={{ gridColumn: 'span 4' }}><label htmlFor="a-pout">$ / M output tokens</label><input id="a-pout" type="number" step="0.01" className="input" value={priceOut} onChange={(e) => setPriceOut(e.target.value)} /></div>
      </div>
      <Note>Prices are only used to estimate costs. Check the current Bedrock pricing.</Note>
      <ErrorNote error={save.error} />
      <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={!name || !modelId || !providerId || save.isPending} onClick={() => save.mutate()}>{initial ? 'Save' : 'Add agent'}</button>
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
    onMutate: (a) => setTests((t) => ({ ...t, [a.id]: 'Testing…' })),
    onSuccess: ({ a, r }) => setTests((t) => ({ ...t, [a.id]: r.ok ? `Responds in ${r.latency_s} s` : r.error ?? 'Failed' })),
  })
  return (
    <>
      <PageHead title="Agents" sub="An agent = a model + a perception mode. Compare them on the same tasks to see who succeeds, where, and at what cost."
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus aria-hidden /> Add an agent</button>} />
      {agents.isLoading ? <Loading /> : !agents.data?.length ? <Empty title="No agents" /> : (
        <div style={{ borderTop: '1px solid var(--rule)' }}>
          {agents.data.map((a) => (
            <article key={a.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) repeat(3, minmax(0, 0.6fr)) auto', gap: 'var(--s5)', alignItems: 'start', padding: 'var(--s4) 0', borderBottom: '1px solid var(--rule-2)', opacity: a.enabled ? 1 : 0.55 }}>
              <div>
                <h2 style={{ fontSize: 'var(--fs-xl)', fontWeight: 650, fontStretch: '85%' }}>{a.name}</h2>
                <div className="mono muted" style={{ fontSize: 12 }}>{a.provider} · {a.model_id}</div>
                <div className="row" style={{ marginTop: 6 }}><span className="tag ink">{a.perception}</span>{!a.enabled && <span className="tag">disabled</span>}{tests[a.id] && <span className="tag">{tests[a.id]}</span>}</div>
              </div>
              <div><div className="label">Success (90 d)</div><div style={{ fontSize: 'var(--fs-2xl)', fontWeight: 650, fontStretch: '78%' }}>{fmtPct(a.stats?.rate)}</div>{a.stats && <Reliability value={a.stats.reliability} n={a.stats.valid} />}</div>
              <div><div className="label">Cost per success</div><div className="num" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{fmtUsd(a.stats?.cost_per_success)}</div><div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>${a.price_in}/${a.price_out} per M tokens</div></div>
              <div><div className="label">Median steps</div><div className="num" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{a.stats?.median_steps ?? '—'}</div></div>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="btn small" onClick={() => test.mutate(a)}><Zap aria-hidden /> Test</button>
                <button className="btn small" onClick={() => toggle.mutate(a)}>{a.enabled ? 'Disable' : 'Enable'}</button>
                <button className="icon-btn" title="Edit" onClick={() => setEditing(a)}><Pencil aria-hidden /><span className="visually-hidden">Edit</span></button>
              </div>
            </article>
          ))}
        </div>
      )}
      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add an agent' : 'Edit agent'}>
        {editing && <AgentForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Drawer>
    </>
  )
}
