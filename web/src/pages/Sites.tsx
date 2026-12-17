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
        <label htmlFor="s-url">Adresse du site</label>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input id="s-url" className="input mono" placeholder="https://www.exemple.fr" value={url} autoFocus
            onChange={(e) => setUrl(e.target.value)} onBlur={() => url && check.mutate()} onKeyDown={(e) => { if (e.key === 'Enter') check.mutate() }} />
          <button className="btn" onClick={() => check.mutate()} disabled={!url || check.isPending}>{check.isPending ? 'Vérification…' : 'Vérifier'}</button>
        </div>
        {c && (c.ok
          ? <span className="hint" style={{ color: '#0e6b2b', fontWeight: 600 }}>Le site répond (HTTP {c.status}){c.final_url && c.final_url !== c.url ? ` · redirigé vers ${c.final_url}` : ''}.</span>
          : <span className="err">{c.error ?? `Le site répond avec une erreur HTTP ${c.status}.`}</span>)}
      </div>
      <div className="field">
        <label htmlFor="s-name">Nom affiché</label>
        <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Rempli depuis le titre de la page" />
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Relation avec ce site</legend>
        <div className="choice-list">
          <label className="choice"><input type="radio" name="own" checked={ownership === 'tiers'} onChange={() => setOwnership('tiers')} />
            <span><b>Site tiers</b><br /><span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Tâches en lecture seule par défaut, cadence limitée, robots.txt respecté.</span></span><span /></label>
          <label className="choice"><input type="radio" name="own" checked={ownership === 'proprietaire'} onChange={() => setOwnership('proprietaire')} />
            <span><b>Mon site ou celui d'un client qui a donné son accord</b><br /><span className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Autorise les tâches transactionnelles (création de compte, commande de test).</span></span><span /></label>
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="s-notes">Notes</label>
        <textarea id="s-notes" className="textarea" style={{ minHeight: 64 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contact, environnement (préproduction…), restrictions" />
      </div>
      <ErrorNote error={create.error} />
      <button className="btn primary" style={{ justifyContent: 'center', height: 44 }} disabled={!url || create.isPending} onClick={() => create.mutate()}>
        Ajouter le site et créer sa première tâche
      </button>
    </>
  )
}

export default function Sites() {
  const sites = useSites()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const adding = params.get('ajouter') === '1'

  return (
    <>
      <PageHead title="Sites" sub="Le score « Prêt pour les agents » combine le taux de réussite (80 %), l'efficacité des parcours (10 %) et les obstacles relevés (10 %). Un obstacle bloquant non résolu plafonne le score à 49."
        actions={<button className="btn primary" onClick={() => setParams({ ajouter: '1' })}><Plus aria-hidden /> Ajouter un site</button>} />
      <ErrorNote error={sites.error} />
      {sites.isLoading ? <Loading /> : !sites.data?.length ? (
        <Empty title="Aucun site" action={<button className="btn primary" onClick={() => setParams({ ajouter: '1' })}>Ajouter un site</button>}>Ajoutez l'adresse d'un site pour définir les tâches que les agents devront y accomplir.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Site</th><th>Score</th><th className="num">Réussite</th><th>Fiabilité</th><th className="num">Tâches</th><th>Signal</th><th>Dernier essai</th></tr></thead>
            <tbody>
              {sites.data.map((s) => (
                <tr key={s.id} className="link-row" tabIndex={0} onClick={() => navigate(`/sites/${s.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/sites/${s.id}`) }}>
                  <td><b>{s.name}</b>{s.kind === 'demo' ? <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>Boutique démo locale</div> : <div className="url">{s.base_url}</div>}</td>
                  <td><Grade grade={s.grade} score={typeof s.score === 'number' ? s.score : null} />{s.provisional && <span className="tag warn" style={{ marginLeft: 6 }}>provisoire</span>}</td>
                  <td className="num">{fmtPct(s.rate)}</td>
                  <td>{s.runs ? <Reliability value={s.reliability} n={s.runs} /> : <span className="muted">aucun essai</span>}</td>
                  <td className="num">{typeof s.tasks === 'number' ? s.tasks : s.tasks?.length}</td>
                  <td>{s.regressions ? <span className="tag alert">{s.regressions} régression{s.regressions > 1 ? 's' : ''}</span> : s.ownership === 'tiers' && s.kind !== 'demo' ? <span className="tag">tiers</span> : null}</td>
                  <td className="muted">{fmtAgo(s.last_run_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sites.data?.some((s) => s.kind === 'demo') && (
        <div style={{ marginTop: 'var(--s5)' }}><Note>La boutique démo existe en deux versions, piégée et corrigée : <Link to="/avant-apres">comparez-les en avant / après</Link>.</Note></div>
      )}
      <Drawer open={adding} onClose={() => setParams({})} title="Ajouter un site">
        {adding && <AddSite onDone={(s) => { qc.invalidateQueries({ queryKey: ['sites'] }); navigate(`/taches/nouvelle?site=${s.id}`) }} />}
      </Drawer>
    </>
  )
}
