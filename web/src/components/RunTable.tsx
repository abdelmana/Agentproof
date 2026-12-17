import { useNavigate } from 'react-router-dom'

import type { RunSummary } from '../api/types'
import { fmtAgo, fmtDateTime, fmtDuration, fmtUsd } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { VerdictMark, verdictLabel } from '../lib/verdict'

/** Run table: one row = one run, clickable through to the proof page. */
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
            <th>Task</th>
            <th>Agent</th>
            <th className="num">Steps</th>
            <th className="num">Duration</th>
            {!on && <th className="num">Cost</th>}
            <th>{compactDate ? 'When' : 'Finished'}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="link-row" onClick={() => navigate(`/runs/${r.id}`)}
              onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/runs/${r.id}`) }} tabIndex={0}>
              <td className="c-verdict"><VerdictMark code={r.verdict_code} status={r.status} label={r.retry_of ? `${verdictLabel(r.verdict_code, r.verdict_label)} (retry)` : undefined} /></td>
              {showSite && <td className="c-site">{r.site}</td>}
              <td className="c-task">{r.task}</td>
              <td className="c-agent">{r.agent}</td>
              <td className="num c-steps">{r.n_steps}{r.max_steps ? <span className="muted">/{r.max_steps}</span> : null}</td>
              <td className="num c-dur">{r.status === 'queued' ? '—' : fmtDuration(r.duration_s)}</td>
              {!on && <td className="num c-cost">{fmtUsd(r.cost_usd)}</td>}
              <td className="muted c-when" title={fmtDateTime(r.finished_at ?? r.queued_at)}>
                {r.status === 'queued' ? `queued${r.position ? ` (#${r.position})` : ''}` : compactDate ? fmtAgo(r.finished_at ?? r.started_at) : fmtDateTime(r.finished_at ?? r.started_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
