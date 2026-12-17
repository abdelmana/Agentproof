import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'

import { post } from '../api/client'
import { useProviders, useSettings } from '../api/hooks'
import { ErrorNote, Loading, Note, PageHead, Section } from '../components/ui'
import { fmtUsd } from '../lib/format'

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: '260px minmax(0, 1fr)', gap: '10px var(--s5)', margin: 0, fontSize: 'var(--fs-sm)' }}>
      {rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt className="label">{k}</dt><dd style={{ margin: 0 }}>{v}</dd></div>)}
    </dl>
  )
}

export default function Settings() {
  const s = useSettings()
  const providers = useProviders()
  const qc = useQueryClient()
  const imp = useMutation({ mutationFn: () => post<{ campaigns: number; runs: number }>('/import'), onSuccess: () => qc.invalidateQueries() })
  if (s.isLoading || !s.data) return <Loading />
  const d = s.data
  const p = d.portal as Record<string, number | boolean | string[]>
  return (
    <>
      <PageHead title="Settings" sub={<>These settings are edited in <code>{d.config_path}</code>; restart the portal afterwards. Sites, tasks, agents and schedules are managed here, in the portal.</>} />
      <Section title="Model providers" aside={<span>API keys in .env, never in the portal</span>}>
        <table className="table">
          <thead><tr><th>Provider</th><th>Type</th><th>Access</th><th>Status</th><th>Role</th></tr></thead>
          <tbody>{providers.data?.map((p) => {
            const c = d.providers[p.id] ?? {}
            return (
              <tr key={p.id}><td><b>{p.label}</b></td><td><code>{p.type}</code></td>
                <td className="mono" style={{ fontSize: 12 }}>{c.aws_profile ? `profile ${c.aws_profile} · ${c.region ?? ''}` : c.base_url ?? (c.api_key_env ? `$${c.api_key_env}` : '—')}</td>
                <td>{p.ok ? <span className="tag ink">ready</span> : <span className="tag warn">{p.detail}</span>}</td>
                <td>{[p.default && 'default', p.judge && 'judge'].filter(Boolean).join(' · ') || '—'}</td></tr>)
          })}</tbody>
        </table>
      </Section>
      <Section title="Judge">
        <Rows rows={[
          ['Enabled', d.judge.enabled ? 'yes' : 'no'], ['Provider', <code>{d.judge.provider}</code>], ['Model', <code>{d.judge.model_id}</code>],
          ['Confidence threshold', `${d.judge.min_confidence}%: below it, a “Success” becomes “Needs review”`],
          ['Indicative price', `$${d.judge.price_input_per_mtok} / $${d.judge.price_output_per_mtok} per million tokens`],
        ]} />
      </Section>
      <Section title="Budget and safeguards">
        <Rows rows={[
          ['Daily budget', fmtUsd(Number(p.daily_budget_usd), 0)], ['Monthly budget', fmtUsd(Number(p.monthly_budget_usd), 0)],
          ['Confirmation above', `${fmtUsd(Number(p.confirm_above_usd))} per campaign`],
          ['Maximum run duration', `${p.run_timeout_s} s`],
          ['Third-party sites', `${p.domain_min_interval_s} s minimum between two runs · ${p.domain_daily_max} runs per 24 h per domain · robots.txt respected`],
          ['Test email domains', (p.allowed_email_domains as string[]).join(', ')],
        ]} />
      </Section>
      <Section title="Execution">
        <Rows rows={[
          ['Default maximum steps', String(d.run.max_steps)], ['Timeout per action', `${d.run.action_timeout_ms} ms`],
          ['Browser', d.run.headless ? 'hidden (headless)' : 'visible'], ['Window', `${d.run.viewport_width} × ${d.run.viewport_height}`],
          ['Video', d.report.record_video ? 'recorded' : 'no'], ['Portal data', <code>{d.data_dir}</code>],
        ]} />
      </Section>
      <Section title="Legacy reports">
        <p className="soft" style={{ marginBottom: 'var(--s3)', maxWidth: '70ch' }}>Imports the campaigns launched from the command line (<code>rapports/</code> folder) with their videos and screenshots. Campaigns already imported are skipped.</p>
        <button className="btn" onClick={() => imp.mutate()} disabled={imp.isPending}><Download aria-hidden /> {imp.isPending ? 'Importing…' : 'Import reports'}</button>
        {imp.data && <div style={{ marginTop: 'var(--s3)' }}><Note>{imp.data.campaigns} campaign{imp.data.campaigns === 1 ? '' : 's'} and {imp.data.runs} run{imp.data.runs === 1 ? '' : 's'} imported.</Note></div>}
        <ErrorNote error={imp.error} />
      </Section>
    </>
  )
}
