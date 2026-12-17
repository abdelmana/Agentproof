import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, CircleX, RotateCcw, Square, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { post } from '../api/client'
import { useRun } from '../api/hooks'
import type { ProofItem, RunDetail as Run, Step } from '../api/types'
import { AgentPlate, ErrorNote, Loading, Note, Section } from '../components/ui'
import { fmtDateTime, fmtDuration, fmtInt, fmtUsd, hostOf } from '../lib/format'
import { usePresentation } from '../lib/presentation'
import { FAMILY_COLOR, Severity, VerdictMark, verdictMeta } from '../lib/verdict'

const SAFETY: Record<string, string> = { lecture_seule: 'Lecture seule', jusqu_au_seuil: "Jusqu'au seuil", transactionnel: 'Transactionnel' }

/** Positions des étapes dans la vidéo : horodatage réel si présent, sinon durées cumulées mises à l'échelle. */
function useTimeline(run: Run | undefined, videoDuration: number) {
  return useMemo(() => {
    const steps = run?.steps ?? []
    const end = Math.max(0, videoDuration - (run?.video ? run.end_card_seconds : 0))
    if (!steps.length) return { starts: [] as number[], end }
    const real = steps.some((s) => s.t_start > 0)
    if (real) return { starts: steps.map((s) => s.t_start), end: Math.max(end, steps[steps.length - 1].t_start + 1) }
    const total = steps.reduce((a, s) => a + (s.duration_s || 1), 0)
    let acc = 0
    const scale = end > 0 ? end / total : 1
    const starts = steps.map((s) => { const t = acc * scale; acc += s.duration_s || 1; return t })
    return { starts, end: end || acc }
  }, [run?.steps, run?.video, run?.end_card_seconds, videoDuration])
}

/** Résultat d'une action : phrase française, détail technique brut repliable. */
function Result({ text, error }: { text: string; error: boolean }) {
  let [main, detail] = text.split('\n[détail] ')
  if (!detail && /intercepts pointer events/.test(main)) {
    const cls = main.match(/class="([^"\s]+)/)?.[1]
    detail = main.replace(/^Échec : /, '')
    main = `Échec : un autre élément recouvre la cible et intercepte le clic${cls ? ` (div.${cls})` : ''}.`
  }
  return (
    <div style={{ color: error ? '#a12626' : undefined, fontWeight: error ? 600 : 400 }}>
      {main}
      {detail && <details style={{ marginTop: 4, fontWeight: 400, color: 'var(--ink-3)' }} onClick={(e) => e.stopPropagation()}>
        <summary style={{ fontSize: 11 }}>Détail technique</summary>
        <div className="mono" style={{ fontSize: 11, wordBreak: 'break-word' }}>{detail}</div>
      </details>}
    </div>
  )
}

function proofStep(p: ProofItem, steps: Step[]) {
  if (p.step_n) return p.step_n
  if (p.found_in === 'FINALE') return steps.length ? steps[steps.length - 1].n : null
  return null
}

function VerdictBand({ run }: { run: Run }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { mask } = usePresentation()
  const review = useMutation({
    mutationFn: (verdict: 'reussi' | 'echec') => post(`/runs/${run.id}/review`, { verdict }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['run', run.id] }),
  })
  const cancel = useMutation({ mutationFn: () => post(`/runs/${run.id}/cancel`), onSuccess: () => qc.invalidateQueries({ queryKey: ['run', run.id] }) })
  const retry = useMutation({ mutationFn: () => post<{ id: number }>(`/runs/${run.id}/retry`), onSuccess: (r) => navigate(`/essais/${r.id}`) })
  const meta = verdictMeta(run.verdict_code)
  const verified = run.proofs.filter((p) => p.verified).length
  const live = run.status === 'queued' || run.status === 'running'
  const color = meta ? FAMILY_COLOR[meta.family] : 'var(--ink)'
  const cause = run.error || run.judge?.reasoning || run.outcome.details

  return (
    <section style={{ borderTop: `6px solid ${live ? 'var(--ink)' : color}`, paddingTop: 'var(--s4)', display: 'grid', gap: 'var(--s4)' }} aria-live="polite">
      <div className="row" style={{ alignItems: 'baseline', gap: 'var(--s5)' }}>
        <h2 style={{ fontSize: 'clamp(2.5rem, 5vw, var(--fs-4xl))', lineHeight: 0.95, fontWeight: 700, fontStretch: '72%', letterSpacing: '-0.03em' }}>
          {run.status === 'queued' ? 'En file' : run.status === 'running' ? 'En cours' : meta?.label ?? 'Sans verdict'}
        </h2>
        {live && run.status === 'running' && (
          <span className="num" style={{ fontSize: 'var(--fs-2xl)', fontWeight: 600, fontStretch: '75%' }}>étape {String(run.n_steps).padStart(2, '0')}/{run.max_steps ?? 25}</span>
        )}
        {run.status === 'queued' && run.queue_position && <span className="soft">{run.queue_position}e dans la file</span>}
        <span className="spacer" />
        <div className="row hide-in-presentation">
          {live && <button className="btn" onClick={() => cancel.mutate()} disabled={run.cancel_requested}><Square aria-hidden /> {run.cancel_requested ? 'Annulation…' : "Annuler l'essai"}</button>}
          {!live && <button className="btn" onClick={() => retry.mutate()}><RotateCcw aria-hidden /> Relancer</button>}
        </div>
      </div>

      {!live && (
        <div className="row" style={{ gap: 'var(--s4)', fontSize: 'var(--fs-sm)' }}>
          {meta && <VerdictMark code={run.verdict_code} />}
          <span className="tag ink">{run.verdict_by === 'juge' ? `Verdict du juge IA · confiance ${run.judge_confidence ?? '—'} %` : run.verdict_by === 'humain' ? 'Verdict après revue humaine' : 'Verdict par critères fixes'}</span>
          {run.proofs.length > 0 && <span className="tag ink">{verified}/{run.proofs.length} pièce{run.proofs.length > 1 ? 's' : ''} vérifiée{verified > 1 ? 's' : ''}</span>}
        </div>
      )}

      {cause && !live && (
        <div className="cause-grid">
          <span className="label">{run.error ? 'Erreur' : 'Cause probable'}</span>
          <p style={{ fontSize: 'var(--fs-lg)', lineHeight: 1.45 }}>{mask(cause)}</p>
        </div>
      )}
      {run.judge?.note && <Note kind="warn">{run.judge.note}</Note>}
      {run.disagreement && <Note kind="warn"><b>Désaccord entre le juge et les critères fixes de la tâche.</b> Regardez la vidéo : les critères sont peut-être mal écrits pour ce site.</Note>}
      {run.verdict_code === 'a_verifier' && (
        <Note kind="warn">
          <b>Revue humaine attendue.</b> Le juge n'a pas trouvé de preuve suffisante. Après avoir regardé la vidéo, tranchez :
          <span className="row" style={{ marginTop: 'var(--s2)' }}>
            <button className="btn small" onClick={() => review.mutate('reussi')}><Check aria-hidden /> Réussi</button>
            <button className="btn small" onClick={() => review.mutate('echec')}><CircleX aria-hidden /> Échec</button>
          </span>
        </Note>
      )}
    </section>
  )
}

function Scrubber({ steps, starts, end, current, pins, onSeek, active }: {
  steps: Step[]; starts: number[]; end: number; current: number; pins: { idx: number; step: number }[]
  onSeek: (t: number, n: number) => void; active: number | null
}) {
  if (!steps.length || end <= 0) return null
  return (
    <div style={{ marginTop: 'var(--s3)' }}>
      <div style={{ position: 'relative', height: 22 }} aria-hidden>
        {pins.map((p) => {
          const i = steps.findIndex((s) => s.n === p.step)
          if (i < 0) return null
          const segEnd = starts[i + 1] ?? end
          const left = ((starts[i] + segEnd) / 2 / end) * 100
          const same = pins.filter((q) => q.step === p.step)
          const offset = (same.indexOf(p) - (same.length - 1) / 2) * 20
          return <span key={p.idx} style={{ position: 'absolute', left: `calc(${left}% + ${offset}px)`, transform: 'translateX(-50%)', bottom: 2, fontSize: 11, fontWeight: 700, background: 'var(--marker)', padding: '0 4px', lineHeight: '16px' }}>{p.idx}</span>
        })}
      </div>
      <div style={{ display: 'flex', gap: 2, height: 20, position: 'relative' }} role="group" aria-label="Étapes de l'essai">
        {steps.map((s, i) => {
          const segEnd = starts[i + 1] ?? end
          const w = Math.max(0.5, ((segEnd - starts[i]) / end) * 100)
          const isActive = active === s.n
          return (
            <button key={s.n} title={`Étape ${s.n} · ${s.action}`} onClick={() => onSeek(starts[i] + 0.05, s.n)}
              style={{ flex: `0 0 calc(${w}% - 2px)`, border: 0, padding: 0, cursor: 'pointer',
                background: s.is_error ? 'var(--v-blocked)' : isActive ? 'var(--ink)' : '#b9b8b0' }}>
              <span className="visually-hidden">Aller à l'étape {s.n}</span>
            </button>
          )
        })}
        <span style={{ position: 'absolute', top: -3, bottom: -3, width: 2, background: 'var(--ink)', left: `${Math.min(100, (current / end) * 100)}%`, pointerEvents: 'none' }} aria-hidden />
      </div>
      <div className="row muted" style={{ justifyContent: 'space-between', fontSize: 'var(--fs-xs)', marginTop: 4 }}>
        <span>Étape 1</span><span>gris : action · rouge : action en échec · jaune : pièce</span><span>Étape {steps[steps.length - 1].n}</span>
      </div>
    </div>
  )
}

/** Plaque recalée : chaque capture dans le même cadre 16:10, à la même échelle. */
function Plate({ src, caption, quote, third }: { src: string | null; caption: string; quote?: string; third?: boolean }) {
  return (
    <figure style={{ margin: 0 }}>
      <div className={third ? 'third-media' : ''} style={{ aspectRatio: '16 / 10', border: '1px solid var(--ink)', background: 'var(--paper-2)', overflow: 'hidden' }}>
        {src ? <img src={src} alt={caption} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : <div className="muted" style={{ height: '100%', display: 'grid', placeItems: 'center' }}>Pas de capture</div>}
      </div>
      <figcaption style={{ fontSize: 'var(--fs-xs)', color: 'var(--ink-2)', marginTop: 6 }}>
        {caption}
        {quote && <> — <mark style={{ background: 'var(--marker-wash)', padding: '0 2px' }}>« {quote} »</mark></>}
      </figcaption>
    </figure>
  )
}

export default function RunDetail() {
  const id = Number(useParams().id)
  const run = useRun(id)
  const [params, setParams] = useSearchParams()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [piece, setPiece] = useState<number | null>(params.get('piece') ? Number(params.get('piece')) : null)
  const [stepSel, setStepSel] = useState<number | null>(params.get('etape') ? Number(params.get('etape')) : null)
  const { on, mask } = usePresentation()
  const r = run.data
  const { starts, end } = useTimeline(r, duration)

  const activeStep = useMemo(() => {
    if (!r?.steps.length || !duration) return null
    let n: number | null = null
    r.steps.forEach((s, i) => { if (starts[i] <= current + 0.01) n = s.n })
    return n
  }, [r?.steps, starts, current, duration])

  const seek = (t: number) => {
    const v = videoRef.current
    if (v) { v.currentTime = Math.max(0, t); v.pause() }
  }
  const goStep = (n: number) => {
    if (!r) return
    const i = r.steps.findIndex((s) => s.n === n)
    if (i >= 0) seek(starts[i] + 0.05)
    setStepSel(n); setPiece(null)
    setParams({ etape: String(n) }, { replace: true })
  }
  const goPiece = (p: ProofItem) => {
    if (!r) return
    const n = proofStep(p, r.steps)
    if (n) {
      const i = r.steps.findIndex((s) => s.n === n)
      if (i >= 0) seek(p.found_in === 'FINALE' ? Math.max(starts[i] + 0.05, end - 0.2) : starts[i] + 0.05)
    }
    setPiece(p.idx); setStepSel(n)
    setParams({ piece: String(p.idx) }, { replace: true })
  }

  // Lien partagé (?etape= / ?piece=) : se positionner une fois la vidéo prête.
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current || !r || !duration) return
    applied.current = true
    const pp = params.get('piece'), sp = params.get('etape')
    if (pp) { const p = r.proofs.find((x) => x.idx === Number(pp)); if (p) goPiece(p) }
    else if (sp) goStep(Number(sp))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, duration])

  if (run.isLoading) return <Loading />
  if (run.error || !r) return <ErrorNote error={run.error ?? 'Essai introuvable'} />

  const live = r.status === 'queued' || r.status === 'running'
  const third = r.site_kind !== 'demo'
  const lastStep = r.steps[r.steps.length - 1]
  const selProof = piece !== null ? r.proofs.find((p) => p.idx === piece) : undefined
  const plateStep = r.steps.find((s) => s.n === (stepSel ?? activeStep ?? lastStep?.n))
  const plate = selProof
    ? { src: selProof.capture ?? (plateStep?.screenshot ?? r.final_capture), caption: `Pièce ${selProof.idx} · ${selProof.capture ? 'page finale, citation surlignée' : selProof.found_in === 'FINALE' ? 'page finale' : `étape ${selProof.step_n}`}`, quote: selProof.capture ? undefined : selProof.quote }
    : live ? { src: lastStep?.screenshot ?? null, caption: lastStep ? `Dernière étape (${lastStep.n}) · ${hostOf(lastStep.url)}` : 'En attente de la première étape' }
    : plateStep ? { src: plateStep.screenshot, caption: `Étape ${plateStep.n} · ${plateStep.url}` } : { src: r.final_capture, caption: 'Page finale' }
  const pins = r.proofs.filter((p) => p.verified).map((p) => ({ idx: p.idx, step: proofStep(p, r.steps) ?? -1 }))

  return (
    <>
      <header style={{ marginBottom: 'var(--s5)' }}>
        <Link to="/essais" className="row soft" style={{ gap: 4, fontSize: 'var(--fs-sm)', textDecoration: 'none', marginBottom: 'var(--s4)' }}><ArrowLeft size={14} aria-hidden /> Essais</Link>
        <h1 className="page-title" style={{ fontSize: 'var(--fs-2xl)' }}><Link to={`/sites/${r.site_id}`} style={{ textDecoration: 'none' }}>{r.site}</Link> · {r.task}</h1>
        <div className="row" style={{ marginTop: 'var(--s3)', fontSize: 'var(--fs-sm)' }}>
          <AgentPlate agent={{ name: r.agent, model_id: r.model_id, provider: r.provider, perception: r.perception }} />
          <span className="soft">Essai {!on && `n° ${r.id} · `}{fmtDateTime(r.started_at ?? r.queued_at)}</span>
          <span className="tag">{SAFETY[r.safety_level] ?? 'Import'}</span>
          {r.retry_of && <span className="tag">relance de l'essai n° {r.retry_of}</span>}
        </div>
      </header>

      <VerdictBand run={r} />

      <Section idx="1" title="Ce que l'agent a vu">
        <div className="grid-12">
          <div className="span-7">
            {r.video && !live ? (
              <>
                <div className={third ? 'third-media' : ''}><video ref={videoRef} src={r.video} poster={r.final_capture ?? undefined} controls preload="metadata" style={{ width: '100%', aspectRatio: '16 / 10', background: '#000', border: '1px solid var(--ink)' }}
                  onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
                  onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)} /></div>
                <Scrubber steps={r.steps} starts={starts} end={end} current={current} pins={pins} active={activeStep}
                  onSeek={(t, n) => { seek(t); setStepSel(n); setPiece(null) }} />
              </>
            ) : (
              <Plate {...plate} third={third} />
            )}
          </div>
          <div className="span-5" style={{ display: 'grid', gap: 'var(--s4)', alignContent: 'start' }}>
            <h3 className="sub-head" style={{ marginBottom: 0 }}>Pièces du juge</h3>
            {r.proofs.length === 0 && <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{live ? 'Le juge examinera l’essai à la fin.' : 'Aucune pièce : verdict établi sans juge.'}</p>}
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 0, borderTop: r.proofs.length ? '1px solid var(--rule)' : 0 }}>
              {r.proofs.map((p) => (
                <li key={p.idx} style={{ borderBottom: '1px solid var(--rule-2)' }}>
                  <button onClick={() => goPiece(p)} aria-pressed={piece === p.idx}
                    style={{ all: 'unset', cursor: 'pointer', display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', gap: 'var(--s3)', padding: 'var(--s3) 0', width: '100%', background: piece === p.idx ? 'var(--paper-2)' : undefined }}>
                    <span style={{ fontWeight: 700, fontSize: 'var(--fs-sm)' }}>Pièce {p.idx}</span>
                    <span style={{ display: 'grid', gap: 4 }}>
                      <span style={{ fontSize: 'var(--fs-md)', textDecoration: p.verified ? undefined : 'line-through', color: p.verified ? 'var(--ink)' : 'var(--ink-3)' }}>
                        <mark style={{ background: p.verified ? 'var(--marker-wash)' : 'transparent', padding: '0 2px' }}>« {mask(p.quote)} »</mark>
                      </span>
                      <span className="soft" style={{ fontSize: 'var(--fs-sm)' }}>{p.explanation}</span>
                      <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
                        {p.verified
                          ? <span className="row" style={{ gap: 4, color: '#0e6b2b' }}><Check size={13} strokeWidth={3} aria-hidden /> Vérifiée dans {p.found_in === 'FINALE' ? 'la page finale' : `l'étape ${p.step_n}`}</span>
                          : <span className="row" style={{ gap: 4, color: '#a12626' }}><X size={13} strokeWidth={3} aria-hidden /> Rejetée : citation introuvable dans les pages visitées</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {r.judge?.goal && <p style={{ fontSize: 'var(--fs-sm)' }}><span className="label">Objectif vérifié · </span>{r.judge.goal}</p>}
            {r.outcome.details && r.verdict_by === 'juge' && (
              <p style={{ fontSize: 'var(--fs-sm)' }} className="soft"><span className="label" style={{ color: 'var(--ink)' }}>Déclaration de l'agent, non fiable seule · </span>{mask(r.outcome.details)}</p>
            )}
          </div>
        </div>
        {r.video && !live && (
          <div className="grid-12" style={{ marginTop: 'var(--s5)' }}>
            <div className="span-7"><Plate {...plate} third={third} /></div>
            <div className="span-5" style={{ fontSize: 'var(--fs-sm)', alignSelf: 'end' }}>
              <p className="soft">Cliquez une pièce : la vidéo se place sur l'étape d'où vient la citation et la capture correspondante s'affiche ici, au même cadrage que toutes les autres.</p>
            </div>
          </div>
        )}
      </Section>

      <Section idx="2" title="Déroulé" aside={<span>{r.steps.length} étape{r.steps.length > 1 ? 's' : ''}{r.duration_s ? ` · ${fmtDuration(r.duration_s)}` : ''}</span>}>
        {r.steps.length === 0 ? <p className="muted">{live ? 'Les étapes apparaîtront ici en direct.' : 'Aucune étape enregistrée.'}</p> : (
          <div className="table-wrap">
            <table className="table reflow">
              <thead><tr><th className="num">#</th><th>Capture</th><th>Action</th><th>Raison donnée par l'agent</th><th>Résultat</th></tr></thead>
              <tbody>
                {r.steps.map((s) => {
                  const isActive = (activeStep ?? -1) === s.n || stepSel === s.n
                  const pin = pins.filter((p) => p.step === s.n)
                  return (
                    <tr key={s.n} className="link-row" onClick={() => goStep(s.n)} style={{ background: isActive ? 'var(--paper-2)' : undefined }}>
                      <td className="num" style={{ fontWeight: isActive ? 700 : 400, borderLeft: isActive ? '3px solid var(--ink)' : '3px solid transparent' }}>{s.n}</td>
                      <td style={{ width: 132 }}>{s.screenshot && <span className={third ? 'third-media thumb' : ''} style={{ display: 'inline-block', width: 120 }}><img src={s.screenshot} alt="" loading="lazy" style={{ width: 120, aspectRatio: '16 / 10', objectFit: 'cover', objectPosition: 'top', border: '1px solid var(--rule-2)' }} /></span>}</td>
                      <td data-label="Action"><b>{s.action}</b>{s.params.motif ? <span className="tag" style={{ marginLeft: 6 }}>{String(s.params.motif).replace(/_/g, ' ')}</span> : null}{Object.keys(s.params).filter((k) => !['details', 'resume', 'motif'].includes(k)).length > 0 && <div className="mono muted" style={{ fontSize: 11 }}>{mask(Object.entries(s.params).filter(([k]) => !['details', 'resume', 'motif'].includes(k)).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' '))}</div>}
                        {pin.map((p) => <span key={p.idx} style={{ display: 'inline-block', marginTop: 4, marginRight: 4, fontSize: 11, fontWeight: 700, background: 'var(--marker)', padding: '0 4px' }}>Pièce {p.idx}</span>)}</td>
                      <td data-label="Raison donnée par l'agent" style={{ maxWidth: '40ch' }}>{mask(s.reason)}</td>
                      <td data-label="Résultat" style={{ minWidth: '32ch', maxWidth: '56ch' }}><Result text={mask(s.result)} error={s.is_error} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section idx="3" title="Diagnostic" aside={<span>Ce qui gêne les agents sur les pages visitées</span>}>
        {r.issues.length === 0 ? <p className="muted">{live ? 'Le diagnostic se remplit pendant l’essai.' : 'Aucun obstacle détecté sur les pages visitées.'}</p> : (
          <div className="table-wrap">
            <table className="table reflow">
              <thead><tr><th>Gravité</th><th>Comment corriger</th><th>Obstacle</th><th>Page · élément</th><th className="num">Nb</th></tr></thead>
              <tbody>{r.issues.map((i, k) => (
                <tr key={k}>
                  <td><Severity value={i.severity} /></td>
                  <td data-label="Comment corriger" style={{ maxWidth: '52ch' }}>{i.advice}</td>
                  <td data-label="Obstacle"><b>{i.label}</b></td>
                  <td data-label="Page · élément"><code>{i.page}</code> · <code>{i.element}</code>{i.sample && <div className="muted" style={{ fontSize: 11 }}>ex. « {i.sample} »</div>}</td>
                  <td className="num">{i.occurrences}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section idx="4" title="Traçabilité">
        <div className="grid-12" style={{ fontSize: 'var(--fs-sm)' }}>
          <dl className="span-6" style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: '8px var(--s4)', margin: 0 }}>
            <dt className="label">URL de départ</dt><dd className="mono" style={{ margin: 0, wordBreak: 'break-all' }}>{r.start_url || '—'}</dd>
            <dt className="label">Page finale</dt><dd className="mono" style={{ margin: 0, wordBreak: 'break-all' }}>{r.final_url || '—'}</dd>
            <dt className="label">Modèle de l'agent</dt><dd className="mono" style={{ margin: 0 }}>{r.model_id}</dd>
            {r.judge && <><dt className="label">Modèle du juge</dt><dd className="mono" style={{ margin: 0 }}>{r.judge.model_id}</dd></>}
            {r.criteria.text_contains.length > 0 && <><dt className="label">Critères fixes</dt><dd style={{ margin: 0 }}>{r.criteria.ok === null ? '—' : r.criteria.ok ? 'respectés' : `non respectés${r.criteria.check.textes_manquants?.length ? ` (manque : ${r.criteria.check.textes_manquants.join(', ')})` : ''}`}</dd></>}
          </dl>
          {!on && (
            <dl className="span-6" style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: '8px var(--s4)', margin: 0 }}>
              <dt className="label">Coût estimé</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{fmtUsd(r.cost_usd, 3)}</dd>
              <dt className="label">Tokens de l'agent</dt><dd className="num" style={{ margin: 0 }}>{fmtInt(r.tokens.agent_in)} en entrée · {fmtInt(r.tokens.agent_out)} en sortie</dd>
              <dt className="label">Tokens du juge</dt><dd className="num" style={{ margin: 0 }}>{fmtInt(r.tokens.judge_in)} · {fmtInt(r.tokens.judge_out)}</dd>
              <dt className="label">Durée</dt><dd className="num" style={{ margin: 0 }}>{live ? 'en cours' : fmtDuration(r.duration_s)}</dd>
            </dl>
          )}
        </div>
        {r.agent_instruction && (
          <details style={{ marginTop: 'var(--s4)', fontSize: 'var(--fs-sm)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Instruction exacte envoyée à l'agent</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--mono)', fontSize: 12, background: 'var(--paper-2)', padding: 'var(--s4)', marginTop: 'var(--s2)' }}>{mask(r.agent_instruction)}</pre>
          </details>
        )}
      </Section>
    </>
  )
}
