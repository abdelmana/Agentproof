import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { post } from '../api/client'
import { useSites } from '../api/hooks'
import type { Site } from '../api/types'
import { Drawer, Empty, ErrorNote, Grade, Loading, Note, PageHead, Reliability } from '../components/ui'
import { fmtAgo, fmtPct } from '../lib/format'

function AddSite({ onDone }: { onDone: (s: Site) => void }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [ownership, setOwnership] = useState<'tiers' | 'proprietaire'>('tiers')
  const [notes, setNotes] = useState('')
  const check = useMutation({
    mutationFn: () => post<{ ok: boolean; url: string; final_url?: string; status?: number; title?: string; error?: string }>('/sites/check', { url }),
    onSuccess: (r) => { if (r.title && !name) setName(r.title.split(/[|–—-]/)[0].trim().slice(0, 80)) },
  })
  const create = useMutation({ mutationFn: () => post<Site>('/sites', { name: name || url, base_url: url, ownership, notes }), onSuccess: onDone })
  const c = check.data
  return (
    <>
      <div className="field">
        <label htmlFor="s-url">Site address</label>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input id="s-url" className="input mono" placeholder="https://www.example.com" value={url} autoFocus
            onChange={(e) => setUrl(e.target.value)} onBlur={() => url && check.mutate()} onKeyDown={(e) => { if (e.key === 'Enter') check.mutate() }} />
          <button className="btn" onClick={() => check.mutate()} disabled={!url || check.isPending}>{check.isPending ? 'Checking…' : 'Check'}</button>
        </div>
        {c && (c.ok
          ? <span className="hint" style={{ color: '#0e6b2b', fontWeight: 600 }}>The site responds (HTTP {c.status}){c.final_url && c.final_url !== c.url ? ` · redirected to ${c.final_url}` : ''}.</span>
          : <span className="err">{c.error ?? `The site responds with HTTP error ${c.status}.`}</span>)}
      </div>
      <div className="field">
        <label htmlFor="s-name">Display name</label>
        <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Filled in from the page title" />
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Relationship with this site</legend>
        <div className="choice-list">
          <label className="choice"><input type="radio" name="own" checked={ownership === 'tiers'} onChange={() => setOwnership('tiers')} />
            <span><b>Third-party site</b><br /><span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Read-only tasks by default, rate limited, robots.txt respected.</span></span><span /></label>
          <label className="choice"><input type="radio" name="own" checked={ownership === 'proprietaire'} onChange={() => setOwnership('proprietaire')} />
            <span><b>My site, or a client's site with their consent</b><br /><span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Allows transactional tasks (account creation, test order).</span></span><span /></label>
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="s-notes">Notes</label>
        <textarea id="s-notes" className="textarea" style={{ minHeight: 64 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contact, environment (staging…), restrictions" />
      </div>
      <ErrorNote error={create.error} />
      <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={!url || create.isPending} onClick={() => create.mutate()}>
        Add the site and create its first task
      </button>
    </>
  )
}

export default function Sites() {
  const sites = useSites()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const adding = params.get('add') === '1'

  return (
    <>
      <PageHead title="Sites" sub="The agent-readiness score combines the success rate (80%), path efficiency (10%) and the issues found (10%). An unresolved blocking issue caps the score at 49."
        actions={<button className="btn primary" onClick={() => setParams({ add: '1' })}><Plus aria-hidden /> Add a site</button>} />
      <ErrorNote error={sites.error} />
      {sites.isLoading ? <Loading /> : !sites.data?.length ? (
        <Empty title="No sites" action={<button className="btn primary" onClick={() => setParams({ add: '1' })}>Add a site</button>}>Add a site's address to define the tasks the agents will have to accomplish there.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Site</th><th>Score</th><th className="num">Success</th><th>Reliability</th><th className="num">Tasks</th><th>Signal</th><th>Latest run</th></tr></thead>
            <tbody>
              {sites.data.map((s) => (
                <tr key={s.id} className="link-row" tabIndex={0} onClick={() => navigate(`/sites/${s.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/sites/${s.id}`) }}>
                  <td><b>{s.name}</b>{s.kind === 'demo' ? <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Local demo shop</div> : <div className="url">{s.base_url}</div>}</td>
                  <td><Grade grade={s.grade} score={typeof s.score === 'number' ? s.score : null} />{s.provisional && <span className="tag warn" style={{ marginLeft: 6 }}>provisional</span>}</td>
                  <td className="num">{fmtPct(s.rate)}</td>
                  <td>{s.runs ? <Reliability value={s.reliability} n={s.runs} /> : <span className="muted">no runs</span>}</td>
                  <td className="num">{typeof s.tasks === 'number' ? s.tasks : s.tasks?.length}</td>
                  <td>{s.regressions ? <span className="tag alert">{s.regressions} regression{s.regressions === 1 ? '' : 's'}</span> : s.ownership === 'tiers' && s.kind !== 'demo' ? <span className="tag">third-party</span> : null}</td>
                  <td className="muted">{fmtAgo(s.last_run_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sites.data?.some((s) => s.kind === 'demo') && (
        <div style={{ marginTop: 'var(--s5)' }}><Note>The demo shop comes in two versions, trapped and fixed: <Link to="/before-after">compare them in before / after</Link>.</Note></div>
      )}
      <Drawer open={adding} onClose={() => setParams({})} title="Add a site">
        {adding && <AddSite onDone={(s) => { qc.invalidateQueries({ queryKey: ['sites'] }); navigate(`/tasks/new?site=${s.id}`) }} />}
      </Drawer>
    </>
  )
}
