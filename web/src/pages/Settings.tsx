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
      <PageHead title="Réglages" sub={<>Ces réglages se modifient dans <code>{d.config_path}</code>, puis redémarrez le portail. Les sites, tâches, agents et planifications se gèrent ici, dans le portail.</>} />
      <Section title="Fournisseurs de modèles" aside={<span>Clés API dans .env, jamais dans le portail</span>}>
        <table className="table">
          <thead><tr><th>Fournisseur</th><th>Type</th><th>Accès</th><th>État</th><th>Rôle</th></tr></thead>
          <tbody>{providers.data?.map((p) => {
            const c = d.providers[p.id] ?? {}
            return (
              <tr key={p.id}><td><b>{p.label}</b></td><td><code>{p.type}</code></td>
                <td className="mono" style={{ fontSize: 12 }}>{c.aws_profile ? `profil ${c.aws_profile} · ${c.region ?? ''}` : c.base_url ?? (c.api_key_env ? `$${c.api_key_env}` : '—')}</td>
                <td>{p.ok ? <span className="tag ink">prêt</span> : <span className="tag warn">{p.detail}</span>}</td>
                <td>{[p.default && 'par défaut', p.judge && 'juge'].filter(Boolean).join(' · ') || '—'}</td></tr>)
          })}</tbody>
        </table>
      </Section>
      <Section title="Juge IA">
        <Rows rows={[
          ['Actif', d.judge.enabled ? 'oui' : 'non'], ['Fournisseur', <code>{d.judge.provider}</code>], ['Modèle', <code>{d.judge.model_id}</code>],
          ['Seuil de confiance', `${d.judge.min_confidence} % : en dessous, un « réussi » devient « à vérifier »`],
          ['Tarif indicatif', `${d.judge.price_input_per_mtok} / ${d.judge.price_output_per_mtok} $ par million de tokens`],
        ]} />
      </Section>
      <Section title="Budget et garde-fous">
        <Rows rows={[
          ['Budget par jour', fmtUsd(Number(p.daily_budget_usd), 0)], ['Budget par mois', fmtUsd(Number(p.monthly_budget_usd), 0)],
          ['Confirmation au-delà de', `${fmtUsd(Number(p.confirm_above_usd))} par campagne`],
          ['Durée maximale d’un essai', `${p.run_timeout_s} s`],
          ['Sites tiers', `${p.domain_min_interval_s} s minimum entre deux essais · ${p.domain_daily_max} essais par 24 h et par domaine · robots.txt respecté`],
          ['Domaines d’e-mail de test', (p.allowed_email_domains as string[]).join(', ')],
        ]} />
      </Section>
      <Section title="Exécution">
        <Rows rows={[
          ['Étapes maximum par défaut', String(d.run.max_steps)], ['Délai par action', `${d.run.action_timeout_ms} ms`],
          ['Navigateur', d.run.headless ? 'invisible (headless)' : 'visible'], ['Fenêtre', `${d.run.viewport_width} × ${d.run.viewport_height}`],
          ['Vidéo', d.report.record_video ? 'enregistrée' : 'non'], ['Données du portail', <code>{d.data_dir}</code>],
        ]} />
      </Section>
      <Section title="Anciens rapports">
        <p className="soft" style={{ marginBottom: 'var(--s3)', maxWidth: '70ch' }}>Importe les campagnes lancées en ligne de commande (dossier <code>rapports/</code>) avec leurs vidéos et captures. Les campagnes déjà importées sont ignorées.</p>
        <button className="btn" onClick={() => imp.mutate()} disabled={imp.isPending}><Download aria-hidden /> {imp.isPending ? 'Import…' : 'Importer les rapports'}</button>
        {imp.data && <div style={{ marginTop: 'var(--s3)' }}><Note>{imp.data.campaigns} campagne(s) et {imp.data.runs} essai(s) importés.</Note></div>}
        <ErrorNote error={imp.error} />
      </Section>
    </>
  )
}
