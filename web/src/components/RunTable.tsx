import { useNavigate } from 'react-router-dom'

import type { RunSummary } from '../api/types'
import { fmtAgo, fmtDateTime, fmtDuration, fmtUsd } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { VerdictMark } from '../lib/verdict'

/** Tableau d'essais : une ligne = un essai, cliquable vers la page de preuve. */
export function RunTable({ runs, showSite = true, compactDate = false }: { runs: RunSummary[]; showSite?: boolean; compactDate?: boolean }) {
  const navigate = useNavigate()
  const { on } = usePresentation()
  return (
    <div className="table-wrap">
      <table className="table runs">
        <thead>
          <tr>
            <th>Verdict</th>
            {showSite && <th>Site</th>}
            <th>Tâche</th>
            <th>Agent</th>
            <th className="num">Étapes</th>
            <th className="num">Durée</th>
            {!on && <th className="num">Coût</th>}
            <th>{compactDate ? 'Quand' : 'Terminé'}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="link-row" onClick={() => navigate(`/essais/${r.id}`)}
              onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/essais/${r.id}`) }} tabIndex={0}>
              <td className="c-verdict"><VerdictMark code={r.verdict_code} status={r.status} label={r.retry_of ? `${r.verdict_label || ''} (relance)` : undefined} /></td>
              {showSite && <td className="c-site">{r.site}</td>}
              <td className="c-task">{r.task}</td>
              <td className="c-agent">{r.agent}</td>
              <td className="num c-steps">{r.n_steps}{r.max_steps ? <span className="muted">/{r.max_steps}</span> : null}</td>
              <td className="num c-dur">{r.status === 'queued' ? '—' : fmtDuration(r.duration_s)}</td>
              {!on && <td className="num c-cost">{fmtUsd(r.cost_usd)}</td>}
              <td className="muted c-when" title={fmtDateTime(r.finished_at ?? r.queued_at)}>
                {r.status === 'queued' ? `en file${r.position ? ` (${r.position}e)` : ''}` : compactDate ? fmtAgo(r.finished_at ?? r.started_at) : fmtDateTime(r.finished_at ?? r.started_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
