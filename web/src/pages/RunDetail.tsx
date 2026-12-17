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

const SAFETY: Record<string, string> = { lecture_seule: 'Read-only', jusqu_au_seuil: 'Stop before submit', transactionnel: 'Transactional' }

/** Old runs stored French tool names; new runs already send the English ones. */
const ACTION_LABELS: Record<string, string> = {
  cliquer: 'click', saisir: 'type', choisir_option: 'select_option', defiler: 'scroll', attendre: 'wait',
  page_precedente: 'go_back', terminer: 'finish', abandonner: 'give_up',
}
/** Legacy French parameter names / values, shown in English. */
const PARAM_LABELS: Record<string, string> = { texte: 'text', valider: 'submit', secondes: 'seconds' }
const PARAM_VALUES: Record<string, string> = { bas: 'down', haut: 'up' }
const HIDDEN_PARAMS = ['reason', 'raison', 'details', 'resume', 'summary', 'motif', 'cause']
const CAUSE_LABELS: Record<string, string> = {
  element_introuvable: 'element not found', page_bloquee: 'page blocked', information_manquante: 'missing information', autre: 'other',
}

function StepAction({ step, mask }: { step: Step; mask: (t: string) => string }) {
  const cause = step.params.cause ?? step.params.motif
  const shown = Object.entries(step.params).filter(([k]) => !HIDDEN_PARAMS.includes(k))
  return (
    <>
      <b>{ACTION_LABELS[step.action] ?? step.action}</b>
      {cause ? <span className="tag" style={{ marginLeft: 6 }}>{(CAUSE_LABELS[String(cause)] ?? String(cause)).replace(/_/g, ' ')}</span> : null}
      {shown.length > 0 && <div className="mono muted" style={{ fontSize: 11 }}>{mask(shown.map(([k, v]) => `${PARAM_LABELS[k] ?? k}=${JSON.stringify(typeof v === 'string' ? PARAM_VALUES[v] ?? v : v)}`).join(' '))}</div>}
    </>
  )
}

/** The engine appends raw technical detail after this marker (English since the translation, French before). */
const DETAIL_MARKERS = ['\n[detail] ', '\n[détail] ']
function splitDetail(text: string): [string, string | undefined] {
  for (const m of DETAIL_MARKERS) {
    const i = text.indexOf(m)
    if (i >= 0) return [text.slice(0, i), text.slice(i + m.length)]
  }
  return [text, undefined]
}

/** Step positions in the video: real timestamps when present, otherwise scaled cumulative durations. */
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

/** Result of an action: plain sentence, raw technical detail collapsible. */
function Result({ text, error }: { text: string; error: boolean }) {
  let [main, detail] = splitDetail(text)
  if (!detail && /intercepts pointer events/.test(main)) {
    const cls = main.match(/class="([^"\s]+)/)?.[1]
    detail = main.replace(/^(Échec|Failed|Error)\s?: /, '')
    main = `Failed: another element covers the target and intercepts the click${cls ? ` (div.${cls})` : ''}.`
  }
  return (
    <div style={{ color: error ? '#a12626' : undefined, fontWeight: error ? 600 : 400 }}>
      {main}
      {detail && <details style={{ marginTop: 4, fontWeight: 400, color: 'var(--ink-3)' }} onClick={(e) => e.stopPropagation()}>
        <summary style={{ fontSize: 11 }}>Technical detail</summary>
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
  const retry = useMutation({ mutationFn: () => post<{ id: number }>(`/runs/${run.id}/retry`), onSuccess: (r) => navigate(`/runs/${r.id}`) })
  const meta = verdictMeta(run.verdict_code)
  const verified = run.proofs.filter((p) => p.verified).length
  const live = run.status === 'queued' || run.status === 'running'
  const color = meta ? FAMILY_COLOR[meta.family] : 'var(--ink)'
  const cause = run.error || run.judge?.reasoning || run.outcome.details

  return (
    <section style={{ borderTop: `6px solid ${live ? 'var(--ink)' : color}`, paddingTop: 'var(--s4)', display: 'grid', gap: 'var(--s4)' }} aria-live="polite">
      <div className="row" style={{ alignItems: 'baseline', gap: 'var(--s5)' }}>
        <h2 style={{ fontSize: 'clamp(2.5rem, 5vw, var(--fs-4xl))', lineHeight: 0.95, fontWeight: 700, fontStretch: '72%', letterSpacing: '-0.03em' }}>
          {run.status === 'queued' ? 'Queued' : run.status === 'running' ? 'Running' : meta?.label ?? (run.verdict_label || 'No verdict')}
        </h2>
        {live && run.status === 'running' && (
          <span className="num" style={{ fontSize: 'var(--fs-2xl)', fontWeight: 600, fontStretch: '75%' }}>step {String(run.n_steps).padStart(2, '0')}/{run.max_steps ?? 25}</span>
        )}
        {run.status === 'queued' && run.queue_position && <span className="soft">#{run.queue_position} in the queue</span>}
        <span className="spacer" />
        <div className="row hide-in-presentation">
          {live && <button className="btn" onClick={() => cancel.mutate()} disabled={run.cancel_requested}><Square aria-hidden /> {run.cancel_requested ? 'Cancelling…' : 'Cancel run'}</button>}
          {!live && <button className="btn" onClick={() => retry.mutate()}><RotateCcw aria-hidden /> Retry</button>}
        </div>
      </div>

      {!live && (
        <div className="row" style={{ gap: 'var(--s4)', fontSize: 'var(--fs-sm)' }}>
          {meta && <VerdictMark code={run.verdict_code} />}
          <span className="tag ink">{run.verdict_by === 'juge' ? `Judge verdict · confidence ${run.judge_confidence ?? '—'}%` : run.verdict_by === 'humain' ? 'Verdict after human review' : 'Verdict from fixed criteria'}</span>
          {run.proofs.length > 0 && <span className="tag ink">{verified}/{run.proofs.length} exhibit{run.proofs.length === 1 ? '' : 's'} verified</span>}
        </div>
      )}

      {cause && !live && (
        <div className="cause-grid">
          <span className="label">{run.error ? 'Error' : 'Probable cause'}</span>
          <p style={{ fontSize: 'var(--fs-lg)', lineHeight: 1.45 }}>{mask(cause)}</p>
        </div>
      )}
      {run.judge?.note && <Note kind="warn">{run.judge.note}</Note>}
      {run.disagreement && <Note kind="warn"><b>The judge disagrees with the task's fixed criteria.</b> Watch the video: the criteria may be badly written for this site.</Note>}
      {run.verdict_code === 'a_verifier' && (
        <Note kind="warn">
          <b>Human review needed.</b> The judge did not find enough proof. Watch the video, then decide:
          <span className="row" style={{ marginTop: 'var(--s2)' }}>
            <button className="btn small" onClick={() => review.mutate('reussi')}><Check aria-hidden /> Success</button>
            <button className="btn small" onClick={() => review.mutate('echec')}><CircleX aria-hidden /> Failure</button>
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
      <div style={{ display: 'flex', gap: 2, height: 20, position: 'relative' }} role="group" aria-label="Run steps">
        {steps.map((s, i) => {
          const segEnd = starts[i + 1] ?? end
          const w = Math.max(0.5, ((segEnd - starts[i]) / end) * 100)
          const isActive = active === s.n
          return (
            <button key={s.n} title={`Step ${s.n} · ${ACTION_LABELS[s.action] ?? s.action}`} onClick={() => onSeek(starts[i] + 0.05, s.n)}
              style={{ flex: `0 0 calc(${w}% - 2px)`, border: 0, padding: 0, cursor: 'pointer',
                background: s.is_error ? 'var(--v-blocked)' : isActive ? 'var(--ink)' : '#b9b8b0' }}>
              <span className="visually-hidden">Go to step {s.n}</span>
            </button>
          )
        })}
        <span style={{ position: 'absolute', top: -3, bottom: -3, width: 2, background: 'var(--ink)', left: `${Math.min(100, (current / end) * 100)}%`, pointerEvents: 'none' }} aria-hidden />
      </div>
      <div className="row muted" style={{ justifyContent: 'space-between', fontSize: 'var(--fs-xs)', marginTop: 4 }}>
        <span>Step 1</span><span>gray: action · red: failed action · yellow: exhibit</span><span>Step {steps[steps.length - 1].n}</span>
      </div>
    </div>
  )
}

/** Aligned plate: every screenshot in the same 16:10 frame, at the same scale. */
function Plate({ src, caption, quote, third }: { src: string | null; caption: string; quote?: string; third?: boolean }) {
  return (
    <figure style={{ margin: 0 }}>
      <div className={third ? 'third-media' : ''} style={{ aspectRatio: '16 / 10', border: '1px solid var(--ink)', background: 'var(--paper-2)', overflow: 'hidden' }}>
        {src ? <img src={src} alt={caption} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : <div className="muted" style={{ height: '100%', display: 'grid', placeItems: 'center' }}>No screenshot</div>}
      </div>
      <figcaption style={{ fontSize: 'var(--fs-xs)', color: 'var(--ink-2)', marginTop: 6 }}>
        {caption}
        {quote && <> — <mark style={{ background: 'var(--marker-wash)', padding: '0 2px' }}>“{quote}”</mark></>}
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
  const [piece, setPiece] = useState<number | null>(params.get('exhibit') ? Number(params.get('exhibit')) : null)
  const [stepSel, setStepSel] = useState<number | null>(params.get('step') ? Number(params.get('step')) : null)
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
    setParams({ step: String(n) }, { replace: true })
  }
  const goPiece = (p: ProofItem) => {
    if (!r) return
    const n = proofStep(p, r.steps)
    if (n) {
      const i = r.steps.findIndex((s) => s.n === n)
      if (i >= 0) seek(p.found_in === 'FINALE' ? Math.max(starts[i] + 0.05, end - 0.2) : starts[i] + 0.05)
    }
    setPiece(p.idx); setStepSel(n)
    setParams({ exhibit: String(p.idx) }, { replace: true })
  }

  // Shared link (?step= / ?exhibit=): seek once the video is ready.
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current || !r || !duration) return
    applied.current = true
    const pp = params.get('exhibit'), sp = params.get('step')
    if (pp) { const p = r.proofs.find((x) => x.idx === Number(pp)); if (p) goPiece(p) }
    else if (sp) goStep(Number(sp))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, duration])

  if (run.isLoading) return <Loading />
  if (run.error || !r) return <ErrorNote error={run.error ?? 'Run not found'} />

  const live = r.status === 'queued' || r.status === 'running'
  const third = r.site_kind !== 'demo'
  const lastStep = r.steps[r.steps.length - 1]
  const selProof = piece !== null ? r.proofs.find((p) => p.idx === piece) : undefined
  const plateStep = r.steps.find((s) => s.n === (stepSel ?? activeStep ?? lastStep?.n))
  const plate = selProof
    ? { src: selProof.capture ?? (plateStep?.screenshot ?? r.final_capture), caption: `Exhibit ${selProof.idx} · ${selProof.capture ? 'final page, quote highlighted' : selProof.found_in === 'FINALE' ? 'final page' : `step ${selProof.step_n}`}`, quote: selProof.capture ? undefined : selProof.quote }
    : live ? { src: lastStep?.screenshot ?? null, caption: lastStep ? `Latest step (${lastStep.n}) · ${hostOf(lastStep.url)}` : 'Waiting for the first step' }
    : plateStep ? { src: plateStep.screenshot, caption: `Step ${plateStep.n} · ${plateStep.url}` } : { src: r.final_capture, caption: 'Final page' }
  const pins = r.proofs.filter((p) => p.verified).map((p) => ({ idx: p.idx, step: proofStep(p, r.steps) ?? -1 }))

  return (
    <>
      <header style={{ marginBottom: 'var(--s5)' }}>
        <Link to="/runs" className="row soft" style={{ gap: 4, fontSize: 'var(--fs-sm)', textDecoration: 'none', marginBottom: 'var(--s4)' }}><ArrowLeft size={14} aria-hidden /> Runs</Link>
        <h1 className="page-title" style={{ fontSize: 'var(--fs-2xl)' }}><Link to={`/sites/${r.site_id}`} style={{ textDecoration: 'none' }}>{r.site}</Link> · {r.task}</h1>
        <div className="row" style={{ marginTop: 'var(--s3)', fontSize: 'var(--fs-sm)' }}>
          <AgentPlate agent={{ name: r.agent, model_id: r.model_id, provider: r.provider, perception: r.perception }} />
          <span className="soft">Run {!on && `#${r.id} · `}{fmtDateTime(r.started_at ?? r.queued_at)}</span>
          <span className="tag">{SAFETY[r.safety_level] ?? 'Import'}</span>
          {r.retry_of && <span className="tag">retry of run #{r.retry_of}</span>}
        </div>
      </header>

      <VerdictBand run={r} />

      <Section idx="1" title="What the agent saw">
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
            <h3 className="sub-head" style={{ marginBottom: 0 }}>Judge's exhibits</h3>
            {r.proofs.length === 0 && <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{live ? 'The judge will review the run when it ends.' : 'No exhibits: verdict reached without the judge.'}</p>}
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 0, borderTop: r.proofs.length ? '1px solid var(--rule)' : 0 }}>
              {r.proofs.map((p) => (
                <li key={p.idx} style={{ borderBottom: '1px solid var(--rule-2)' }}>
                  <button onClick={() => goPiece(p)} aria-pressed={piece === p.idx}
                    style={{ all: 'unset', cursor: 'pointer', display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', gap: 'var(--s3)', padding: 'var(--s3) 0', width: '100%', background: piece === p.idx ? 'var(--paper-2)' : undefined }}>
                    <span style={{ fontWeight: 700, fontSize: 'var(--fs-sm)' }}>Exhibit {p.idx}</span>
                    <span style={{ display: 'grid', gap: 4 }}>
                      <span style={{ fontSize: 'var(--fs-md)', textDecoration: p.verified ? undefined : 'line-through', color: p.verified ? 'var(--ink)' : 'var(--ink-3)' }}>
                        <mark style={{ background: p.verified ? 'var(--marker-wash)' : 'transparent', padding: '0 2px' }}>“{mask(p.quote)}”</mark>
                      </span>
                      <span className="soft" style={{ fontSize: 'var(--fs-sm)' }}>{p.explanation}</span>
                      <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
                        {p.verified
                          ? <span className="row" style={{ gap: 4, color: '#0e6b2b' }}><Check size={13} strokeWidth={3} aria-hidden /> {p.found_in === 'FINALE' ? 'verified in the final page' : `verified in step ${p.step_n}`}</span>
                          : <span className="row" style={{ gap: 4, color: '#a12626' }}><X size={13} strokeWidth={3} aria-hidden /> Rejected: quote not found in the visited pages</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {r.judge?.goal && <p style={{ fontSize: 'var(--fs-sm)' }}><span className="label">Goal checked · </span>{r.judge.goal}</p>}
            {r.outcome.details && r.verdict_by === 'juge' && (
              <p style={{ fontSize: 'var(--fs-sm)' }} className="soft"><span className="label" style={{ color: 'var(--ink)' }}>Agent's own claim, not reliable on its own · </span>{mask(r.outcome.details)}</p>
            )}
          </div>
        </div>
        {r.video && !live && (
          <div className="grid-12" style={{ marginTop: 'var(--s5)' }}>
            <div className="span-7"><Plate {...plate} third={third} /></div>
            <div className="span-5" style={{ fontSize: 'var(--fs-sm)', alignSelf: 'end' }}>
              <p className="soft">Click an exhibit: the video jumps to the step the quote comes from and the matching screenshot shows here, with the same framing as all the others.</p>
            </div>
          </div>
        )}
      </Section>

      <Section idx="2" title="Step log" aside={<span>{r.steps.length} step{r.steps.length === 1 ? '' : 's'}{r.duration_s ? ` · ${fmtDuration(r.duration_s)}` : ''}</span>}>
        {r.steps.length === 0 ? <p className="muted">{live ? 'Steps will appear here live.' : 'No steps recorded.'}</p> : (
          <div className="table-wrap">
            <table className="table reflow">
              <thead><tr><th className="num">#</th><th>Screenshot</th><th>Action</th><th>Reason given by the agent</th><th>Result</th></tr></thead>
              <tbody>
                {r.steps.map((s) => {
                  const isActive = (activeStep ?? -1) === s.n || stepSel === s.n
                  const pin = pins.filter((p) => p.step === s.n)
                  return (
                    <tr key={s.n} className="link-row" onClick={() => goStep(s.n)} style={{ background: isActive ? 'var(--paper-2)' : undefined }}>
                      <td className="num" style={{ fontWeight: isActive ? 700 : 400, borderLeft: isActive ? '3px solid var(--ink)' : '3px solid transparent' }}>{s.n}</td>
                      <td style={{ width: 132 }}>{s.screenshot && <span className={third ? 'third-media thumb' : ''} style={{ display: 'inline-block', width: 120 }}><img src={s.screenshot} alt="" loading="lazy" style={{ width: 120, aspectRatio: '16 / 10', objectFit: 'cover', objectPosition: 'top', border: '1px solid var(--rule-2)' }} /></span>}</td>
                      <td data-label="Action"><StepAction step={s} mask={mask} />
                        {pin.map((p) => <span key={p.idx} style={{ display: 'inline-block', marginTop: 4, marginRight: 4, fontSize: 11, fontWeight: 700, background: 'var(--marker)', padding: '0 4px' }}>Exhibit {p.idx}</span>)}</td>
                      <td data-label="Reason given by the agent" style={{ maxWidth: '40ch' }}>{mask(s.reason)}</td>
                      <td data-label="Result" style={{ minWidth: '32ch', maxWidth: '56ch' }}><Result text={mask(s.result)} error={s.is_error} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section idx="3" title="Diagnostics" aside={<span>What gets in the agents' way on the visited pages</span>}>
        {r.issues.length === 0 ? <p className="muted">{live ? 'Diagnostics fill in during the run.' : 'No issues detected on the visited pages.'}</p> : (
          <div className="table-wrap">
            <table className="table reflow">
              <thead><tr><th>Severity</th><th>How to fix</th><th>Issue</th><th>Page · element</th><th className="num">Count</th></tr></thead>
              <tbody>{r.issues.map((i, k) => (
                <tr key={k}>
                  <td><Severity value={i.severity} /></td>
                  <td data-label="How to fix" style={{ maxWidth: '52ch' }}>{i.advice}</td>
                  <td data-label="Issue"><b>{i.label}</b></td>
                  <td data-label="Page · element"><code>{i.page}</code> · <code>{i.element}</code>{i.sample && <div className="muted" style={{ fontSize: 11 }}>e.g. “{i.sample}”</div>}</td>
                  <td className="num">{i.occurrences}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section idx="4" title="Audit trail">
        <div className="grid-12" style={{ fontSize: 'var(--fs-sm)' }}>
          <dl className="span-6" style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: '8px var(--s4)', margin: 0 }}>
            <dt className="label">Start URL</dt><dd className="mono" style={{ margin: 0, wordBreak: 'break-all' }}>{r.start_url || '—'}</dd>
            <dt className="label">Final page</dt><dd className="mono" style={{ margin: 0, wordBreak: 'break-all' }}>{r.final_url || '—'}</dd>
            <dt className="label">Agent model</dt><dd className="mono" style={{ margin: 0 }}>{r.model_id}</dd>
            {r.judge && <><dt className="label">Judge model</dt><dd className="mono" style={{ margin: 0 }}>{r.judge.model_id}</dd></>}
            {r.criteria.text_contains.length > 0 && <><dt className="label">Fixed criteria</dt><dd style={{ margin: 0 }}>{r.criteria.ok === null ? '—' : r.criteria.ok ? 'met' : `not met${r.criteria.check.textes_manquants?.length ? ` (missing: ${r.criteria.check.textes_manquants.join(', ')})` : ''}`}</dd></>}
          </dl>
          {!on && (
            <dl className="span-6" style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: '8px var(--s4)', margin: 0 }}>
              <dt className="label">Estimated cost</dt><dd className="num" style={{ margin: 0, fontWeight: 600 }}>{fmtUsd(r.cost_usd, 3)}</dd>
              <dt className="label">Agent tokens</dt><dd className="num" style={{ margin: 0 }}>{fmtInt(r.tokens.agent_in)} input · {fmtInt(r.tokens.agent_out)} output</dd>
              <dt className="label">Judge tokens</dt><dd className="num" style={{ margin: 0 }}>{fmtInt(r.tokens.judge_in)} · {fmtInt(r.tokens.judge_out)}</dd>
              <dt className="label">Duration</dt><dd className="num" style={{ margin: 0 }}>{live ? 'running' : fmtDuration(r.duration_s)}</dd>
            </dl>
          )}
        </div>
        {r.agent_instruction && (
          <details style={{ marginTop: 'var(--s4)', fontSize: 'var(--fs-sm)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Exact instruction sent to the agent</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--mono)', fontSize: 12, background: 'var(--paper-2)', padding: 'var(--s4)', marginTop: 'var(--s2)' }}>{mask(r.agent_instruction)}</pre>
          </details>
        )}
      </Section>
    </>
  )
}
