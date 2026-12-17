// Graphiques SVG du portail. Règles : marques fines (barres ≤ 24 px, extrémité arrondie 4 px côté donnée,
// carrée côté base), 2 px d'espace entre segments, lignes de 2 px, grille en filets, une seule échelle,
// survol sur chaque marque, et une vue tableau pour chaque graphique.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { FAMILY_COLOR, STACK_ORDER } from '../lib/verdict'

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

interface Tip { x: number; y: number; content: ReactNode }
function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null
  return <div className="tooltip" style={{ left: tip.x, top: tip.y }} role="status">{tip.content}</div>
}

/** Barre horizontale : extrémité de donnée arrondie (4 px), base carrée. */
function hbar(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h / 2)
  if (w <= 0) return ''
  return `M${x},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x} Z`
}
/** Colonne : sommet arrondi, base carrée. */
function vbar(x: number, yTop: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h)
  if (h <= 0) return ''
  return `M${x},${yTop + h} V${yTop + rr} Q${x},${yTop} ${x + rr},${yTop} H${x + w - rr} Q${x + w},${yTop} ${x + w},${yTop + rr} V${yTop + h} Z`
}

export function ChartFrame({ legend, table, children, note }: { legend?: ReactNode; table: ReactNode; children: ReactNode; note?: ReactNode }) {
  const [showTable, setShowTable] = useState(false)
  return (
    <div>
      <div className="chart-tools">
        <div className="legend">{legend}</div>
        <button className="btn ghost small" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>
          {showTable ? 'Voir le graphique' : 'Voir le tableau'}
        </button>
      </div>
      {showTable ? <div className="table-wrap">{table}</div> : children}
      {note && <p className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--s2)' }}>{note}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- Taux de réussite (barres + IC Wilson)
export interface RateRow { key: string | number; label: ReactNode; text: string; rate: number | null; lo: number | null; hi: number | null; n: number; sub?: string; href?: string }

export function RateBars({ rows, minN = 5 }: { rows: RateRow[]; minN?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip | null>(null)
  const labelW = Math.min(240, Math.max(150, width * 0.3))
  const valueW = 116
  const plotW = Math.max(60, width - labelW - valueW)
  const rowH = 40, barH = 16
  const x = (v: number) => labelW + (v / 100) * plotW
  const table = (
    <table className="table">
      <thead><tr><th>Ligne</th><th className="num">Taux</th><th className="num">IC 90 %</th><th className="num">n valides</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{r.text}</td><td className="num">{r.rate ?? '—'} %</td><td className="num">{r.lo ?? '—'}–{r.hi ?? '—'}</td><td className="num">{r.n}</td></tr>)}</tbody>
    </table>
  )
  return (
    <ChartFrame table={table} legend={<span>Barre : taux de réussite · trait : intervalle de confiance à 90 % · grisé : moins de {minN} essais</span>}>
      <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={rows.length * rowH + 22} role="img" aria-label="Taux de réussite">
            {[0, 25, 50, 75, 100].map((t) => (
              <g key={t}>
                <line className="grid-line" x1={x(t)} x2={x(t)} y1={0} y2={rows.length * rowH} />
                <text x={x(t)} y={rows.length * rowH + 15} textAnchor="middle">{t} %</text>
              </g>
            ))}
            {rows.map((r, i) => {
              const y = i * rowH + (rowH - barH) / 2
              const weak = r.n < minN
              const fill = weak ? 'var(--ink-3)' : 'var(--ink)'
              return (
                <g key={r.key} opacity={weak ? 0.55 : 1}
                  onMouseMove={(e) => {
                    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content: (
                      <><div className="tt-title">{r.text}</div>
                        <div className="tt-row"><b>{r.rate ?? '—'} %</b><span>de réussite</span></div>
                        <div className="tt-row"><span>IC 90 % : {r.lo ?? '—'}–{r.hi ?? '—'} %</span></div>
                        <div className="tt-row"><span>n = {r.n} essai(s) valide(s){weak ? ' · échantillon faible' : ''}</span></div></>) })
                  }}>
                  <rect className="hit" x={0} y={i * rowH} width={width} height={rowH} />
                  <foreignObject x={0} y={i * rowH} width={labelW - 12} height={rowH}>
                    <div style={{ height: rowH, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontSize: 13, lineHeight: 1.2, overflow: 'hidden' }}>
                      {r.href ? <Link to={r.href} style={{ fontWeight: 600, textDecoration: 'none' }}>{r.label}</Link> : <span style={{ fontWeight: 600 }}>{r.label}</span>}
                      {r.sub && <span style={{ fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{r.sub}</span>}
                    </div>
                  </foreignObject>
                  <line className="axis-line" x1={labelW} x2={labelW} y1={i * rowH + 6} y2={(i + 1) * rowH - 6} />
                  {r.rate !== null && <path d={hbar(labelW, y, Math.max(1, x(r.rate) - labelW), barH)} fill={fill} />}
                  {r.lo !== null && r.hi !== null && (
                    <g stroke="var(--ink)" strokeWidth={1.5}>
                      <line x1={x(r.lo)} x2={x(r.hi)} y1={y + barH + 5} y2={y + barH + 5} />
                      <line x1={x(r.lo)} x2={x(r.lo)} y1={y + barH + 2} y2={y + barH + 8} />
                      <line x1={x(r.hi)} x2={x(r.hi)} y1={y + barH + 2} y2={y + barH + 8} />
                    </g>
                  )}
                  <text x={width - valueW + 12} y={i * rowH + rowH / 2 + 4} style={{ fill: 'var(--ink)', fontSize: 13, fontWeight: 600 }} className="num">
                    {r.rate === null ? '—' : `${Math.round(r.rate)} %`}
                    <tspan style={{ fill: 'var(--ink-3)', fontWeight: 400, fontSize: 11 }}>{`  n=${r.n}`}</tspan>
                  </text>
                </g>
              )
            })}
          </svg>
        )}
        <Tooltip tip={tip} />
      </div>
    </ChartFrame>
  )
}

// ---------------------------------------------------------------- Mix de verdicts (100 % empilé)
export interface MixRow { key: string | number; label: ReactNode; text: string; mix: Record<string, number> }

export function VerdictStack({ rows }: { rows: MixRow[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip | null>(null)
  const labelW = Math.min(240, Math.max(150, width * 0.3))
  const plotW = Math.max(60, width - labelW - 56)
  const rowH = 36, barH = 18, gap = 2
  const groups = rows.map((r) => {
    const counts = STACK_ORDER.map((g) => ({ ...g, n: g.codes.reduce((s, c) => s + (r.mix[c] ?? 0), 0) }))
    return { ...r, counts, total: counts.reduce((s, c) => s + c.n, 0) }
  })
  const present = STACK_ORDER.filter((g) => groups.some((r) => r.counts.find((c) => c.family === g.family)!.n > 0))
  const table = (
    <table className="table">
      <thead><tr><th>Ligne</th>{present.map((g) => <th key={g.family} className="num">{g.label}</th>)}<th className="num">Total</th></tr></thead>
      <tbody>{groups.map((r) => <tr key={r.key}><td>{r.text}</td>{present.map((g) => <td key={g.family} className="num">{r.counts.find((c) => c.family === g.family)!.n}</td>)}<td className="num">{r.total}</td></tr>)}</tbody>
    </table>
  )
  return (
    <ChartFrame table={table} legend={present.map((g) => <span key={g.family}><i style={{ background: FAMILY_COLOR[g.family] }} />{g.label}</span>)}>
      <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={groups.length * rowH} role="img" aria-label="Répartition des verdicts">
            {groups.map((r, i) => {
              const y = i * rowH + (rowH - barH) / 2
              const visible = r.counts.filter((c) => c.n > 0)
              let cursor = labelW
              return (
                <g key={r.key}>
                  <foreignObject x={0} y={i * rowH} width={labelW - 12} height={rowH}>
                    <div style={{ height: rowH, display: 'flex', alignItems: 'center', fontSize: 13, fontWeight: 600, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{r.label}</div>
                  </foreignObject>
                  {visible.map((c, j) => {
                    const w = r.total ? (c.n / r.total) * plotW : 0
                    const last = j === visible.length - 1
                    const segW = Math.max(1, last ? w : w - gap)
                    const x0 = cursor
                    cursor += w
                    const d = last ? hbar(x0, y, segW, barH) : `M${x0},${y} h${segW} v${barH} h${-segW} Z`
                    return (
                      <path key={c.family} d={d} fill={FAMILY_COLOR[c.family]} tabIndex={0}
                        aria-label={`${r.text} — ${c.label} : ${c.n}`}
                        onMouseMove={(e) => {
                          const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                          setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content: (
                            <><div className="tt-title">{r.text}</div>
                              <div className="tt-row"><span className="tt-key" style={{ background: FAMILY_COLOR[c.family] }} /><b>{c.n}</b><span>{c.label} · {Math.round((c.n / r.total) * 100)} %</span></div></>) })
                        }} />
                    )
                  })}
                  <text x={labelW + plotW + 10} y={i * rowH + rowH / 2 + 4} className="num">{r.total}</text>
                </g>
              )
            })}
          </svg>
        )}
        <Tooltip tip={tip} />
      </div>
    </ChartFrame>
  )
}

// ---------------------------------------------------------------- Courbe (score, taux) avec réticule
export interface LineSeries { key: string | number; label: string; color: string; points: { x: string; y: number | null }[] }

export function LineChart({ series, yMax = 100, yUnit = '', height = 220, xFmt = (x: string) => x, annotations = [] }: {
  series: LineSeries[]; yMax?: number; yUnit?: string; height?: number; xFmt?: (x: string) => string
  annotations?: { x: string; label: string }[]
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort()
  const padL = 36, padR = 16, padT = 12, padB = 26
  const plotW = Math.max(40, width - padL - padR), plotH = height - padT - padB
  const xPos = (i: number) => padL + (xs.length <= 1 ? plotW / 2 : (i / (xs.length - 1)) * plotW)
  const yPos = (v: number) => padT + plotH - (v / yMax) * plotH
  const ticks = [0, yMax / 2, yMax]
  const table = (
    <table className="table">
      <thead><tr><th>Date</th>{series.map((s) => <th key={s.key} className="num">{s.label}</th>)}</tr></thead>
      <tbody>{xs.map((x) => <tr key={x}><td>{xFmt(x)}</td>{series.map((s) => <td key={s.key} className="num">{s.points.find((p) => p.x === x)?.y ?? '—'}{yUnit}</td>)}</tr>)}</tbody>
    </table>
  )
  return (
    <ChartFrame table={table} legend={series.length > 1 ? series.map((s) => <span key={s.key}><i className="line" style={{ background: s.color }} />{s.label}</span>) : undefined}>
      <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
        {width > 0 && xs.length > 0 && (
          <svg width={width} height={height} role="img" aria-label="Évolution dans le temps"
            onMouseMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              const rel = e.clientX - box.left - padL
              const i = xs.length <= 1 ? 0 : Math.round((rel / plotW) * (xs.length - 1))
              setHover(Math.max(0, Math.min(xs.length - 1, i)))
            }}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid-line" x1={padL} x2={padL + plotW} y1={yPos(t)} y2={yPos(t)} />
                <text x={padL - 8} y={yPos(t) + 4} textAnchor="end">{t}{yUnit}</text>
              </g>
            ))}
            <line className="axis-line" x1={padL} x2={padL + plotW} y1={yPos(0)} y2={yPos(0)} />
            {xs.map((x, i) => (xs.length <= 8 || i % Math.ceil(xs.length / 8) === 0 || i === xs.length - 1) && (
              <text key={x} x={xPos(i)} y={height - 6} textAnchor="middle">{xFmt(x)}</text>
            ))}
            {annotations.map((a) => {
              const i = xs.indexOf(a.x)
              if (i < 0) return null
              return (
                <g key={a.x}>
                  <line x1={xPos(i)} x2={xPos(i)} y1={padT} y2={padT + plotH} stroke="var(--ink)" strokeWidth={1} />
                  <text x={xPos(i) + 6} y={padT + 10} style={{ fill: 'var(--ink)', fontWeight: 600 }}>{a.label}</text>
                </g>
              )
            })}
            {series.map((s) => {
              const pts = xs.map((x, i) => ({ i, y: s.points.find((p) => p.x === x)?.y ?? null })).filter((p) => p.y !== null) as { i: number; y: number }[]
              const d = pts.map((p, k) => `${k ? 'L' : 'M'}${xPos(p.i)},${yPos(p.y)}`).join(' ')
              const last = pts[pts.length - 1]
              return (
                <g key={s.key}>
                  <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.length === 1 && <circle cx={xPos(pts[0].i)} cy={yPos(pts[0].y)} r={4} fill={s.color} stroke="var(--paper)" strokeWidth={2} />}
                  {last && <circle cx={xPos(last.i)} cy={yPos(last.y)} r={4} fill={s.color} stroke="var(--paper)" strokeWidth={2} />}
                  {last && series.length === 1 && (
                    <text x={xPos(last.i)} y={yPos(last.y) - 10} textAnchor="end" style={{ fill: 'var(--ink)', fontWeight: 650, fontSize: 13 }}>{last.y}{yUnit}</text>
                  )}
                </g>
              )
            })}
            {hover !== null && (
              <g pointerEvents="none">
                <line x1={xPos(hover)} x2={xPos(hover)} y1={padT} y2={padT + plotH} stroke="var(--ink)" strokeWidth={1} opacity={0.35} />
                {series.map((s) => {
                  const v = s.points.find((p) => p.x === xs[hover])?.y
                  return v === null || v === undefined ? null : <circle key={s.key} cx={xPos(hover)} cy={yPos(v)} r={4} fill={s.color} stroke="var(--paper)" strokeWidth={2} />
                })}
              </g>
            )}
          </svg>
        )}
        {hover !== null && width > 0 && (
          <Tooltip tip={{ x: xPos(hover), y: padT + 4, content: (
            <><div className="tt-title">{xFmt(xs[hover])}</div>
              {series.map((s) => {
                const v = s.points.find((p) => p.x === xs[hover])?.y
                return <div key={s.key} className="tt-row"><span className="tt-key" style={{ background: s.color }} /><b>{v ?? '—'}{v !== null && v !== undefined ? yUnit : ''}</b><span>{s.label}</span></div>
              })}</>) }} />
        )}
      </div>
    </ChartFrame>
  )
}

// ---------------------------------------------------------------- Colonnes (dépense / jour) + ligne de budget
export function Columns({ data, refLine, height = 200, fmt, xFmt }: {
  data: { x: string; y: number }[]; refLine?: { y: number; label: string }; height?: number
  fmt: (v: number) => string; xFmt: (x: string) => string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip | null>(null)
  const padL = 48, padR = 12, padT = 16, padB = 26
  const plotW = Math.max(40, width - padL - padR), plotH = height - padT - padB
  const max = Math.max(refLine?.y ?? 0, ...data.map((d) => d.y), 0.01) * 1.1
  const slot = plotW / Math.max(1, data.length)
  const barW = Math.min(24, slot * 0.6)
  const y = (v: number) => padT + plotH - (v / max) * plotH
  const table = (
    <table className="table"><thead><tr><th>Jour</th><th className="num">Dépense</th></tr></thead>
      <tbody>{data.map((d) => <tr key={d.x}><td>{xFmt(d.x)}</td><td className="num">{fmt(d.y)}</td></tr>)}</tbody></table>
  )
  return (
    <ChartFrame table={table} legend={<><span><i style={{ background: 'var(--ink)' }} />Dépense du jour</span>{refLine && <span><i className="line" style={{ background: 'var(--v-blocked)' }} />{refLine.label}</span>}</>}>
      <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="Dépense par jour">
            {[0, max / 2].map((t) => (
              <g key={t}><line className="grid-line" x1={padL} x2={padL + plotW} y1={y(t)} y2={y(t)} />
                <text x={padL - 8} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>
            ))}
            <line className="axis-line" x1={padL} x2={padL + plotW} y1={y(0)} y2={y(0)} />
            {data.map((d, i) => {
              const cx = padL + slot * i + slot / 2
              return (
                <g key={d.x} onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content: <><div className="tt-title">{xFmt(d.x)}</div><div className="tt-row"><b>{fmt(d.y)}</b><span>dépensés</span></div></> })
                }}>
                  <rect className="hit" x={cx - slot / 2} y={padT} width={slot} height={plotH} />
                  <path d={vbar(cx - barW / 2, y(d.y), barW, y(0) - y(d.y))} fill="var(--ink)" />
                  {(data.length <= 10 || i % Math.ceil(data.length / 10) === 0) && <text x={cx} y={height - 6} textAnchor="middle">{xFmt(d.x)}</text>}
                </g>
              )
            })}
            {refLine && (
              <g pointerEvents="none">
                <line x1={padL} x2={padL + plotW} y1={y(refLine.y)} y2={y(refLine.y)} stroke="var(--v-blocked)" strokeWidth={1.5} />
                <text x={padL + plotW} y={y(refLine.y) - 6} textAnchor="end" style={{ fill: 'var(--ink-2)' }}>{refLine.label}</text>
              </g>
            )}
          </svg>
        )}
        <Tooltip tip={tip} />
      </div>
    </ChartFrame>
  )
}

// ---------------------------------------------------------------- Matrice (heatmap séquentielle à une teinte)
const SEQ = ['var(--seq-1)', 'var(--seq-2)', 'var(--seq-3)', 'var(--seq-4)', 'var(--seq-5)', 'var(--seq-6)', 'var(--seq-7)']
const SEQ_DARK_FROM = 4 // à partir de cet échelon, le texte de la cellule passe en blanc

export interface Cell { row: string | number; col: string | number; value: number | null; label: string; detail?: ReactNode; href?: string }

export function HeatMatrix({ rows, cols, cells, max = 100, legend, cellH = 52 }: {
  rows: { key: string | number; label: ReactNode; text: string }[]; cols: { key: string | number; label: string }[]
  cells: Cell[]; max?: number; legend: string; cellH?: number
}) {
  const [tip, setTip] = useState<Tip | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const find = (r: string | number, c: string | number) => cells.find((x) => x.row === r && x.col === c)
  const step = (v: number) => Math.min(SEQ.length - 1, Math.floor((v / max) * (SEQ.length - 1) + 0.0001))
  const table = (
    <table className="table"><thead><tr><th />{cols.map((c) => <th key={c.key} className="num">{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{r.text}</td>{cols.map((c) => <td key={c.key} className="num">{find(r.key, c.key)?.label ?? '—'}</td>)}</tr>)}</tbody></table>
  )
  return (
    <ChartFrame table={table} legend={<span className="row" style={{ gap: 6 }}>{legend} : {SEQ.map((s, i) => <i key={i} style={{ background: s, margin: 0 }} />)} <span>plus foncé = plus élevé</span></span>}>
      <div className="chart" ref={boxRef} onMouseLeave={() => setTip(null)} style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `minmax(160px, 220px) repeat(${cols.length}, minmax(96px, 1fr))`, gap: 2 }}>
          <div />
          {cols.map((c) => <div key={c.key} style={{ fontSize: 12, fontWeight: 600, padding: '0 6px 6px', alignSelf: 'end', color: 'var(--ink-2)' }}>{c.label}</div>)}
          {rows.map((r) => (
            <div key={r.key} style={{ display: 'contents' }}>
              <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', paddingRight: 8, minHeight: cellH }}>{r.label}</div>
              {cols.map((c) => {
                const cell = find(r.key, c.key)
                const s = cell && cell.value !== null ? step(cell.value) : -1
                const content = cell ? (
                  <span style={{ fontWeight: 650, fontSize: 13 }} className="num">{cell.label}</span>
                ) : <span className="muted" style={{ fontSize: 12 }}>—</span>
                const style = { background: s >= 0 ? SEQ[s] : 'var(--paper-2)', color: s >= SEQ_DARK_FROM ? '#fff' : 'var(--ink)', minHeight: cellH, display: 'grid', placeItems: 'center', textDecoration: 'none' }
                const events = cell ? {
                  onMouseMove: (e: React.MouseEvent) => {
                    const box = boxRef.current!.getBoundingClientRect()
                    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content: <><div className="tt-title">{r.text} · {c.label}</div>{cell.detail ?? <div className="tt-row"><b>{cell.label}</b></div>}</> })
                  },
                } : {}
                return cell?.href
                  ? <Link key={c.key} to={cell.href} style={style} {...events} aria-label={`${r.text}, ${c.label} : ${cell.label}`}>{content}</Link>
                  : <div key={c.key} style={style} {...events}>{content}</div>
              })}
            </div>
          ))}
        </div>
        <Tooltip tip={tip} />
      </div>
    </ChartFrame>
  )
}

// ---------------------------------------------------------------- Barres de comptage (une série, une couleur)
export interface CountRow { key: string | number; label: ReactNode; text: string; value: number; display: string; color?: string; href?: string }

export function CountBars({ rows, unit }: { rows: CountRow[]; unit: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip | null>(null)
  const labelW = Math.min(260, Math.max(150, width * 0.34))
  const valueW = 90
  const plotW = Math.max(60, width - labelW - valueW)
  const rowH = 34, barH = 16
  const max = Math.max(...rows.map((r) => r.value), 1)
  const table = (
    <table className="table"><thead><tr><th>Ligne</th><th className="num">{unit}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{r.text}</td><td className="num">{r.display}</td></tr>)}</tbody></table>
  )
  return (
    <ChartFrame table={table}>
      <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={rows.length * rowH} role="img" aria-label={unit}>
            {rows.map((r, i) => {
              const y = i * rowH + (rowH - barH) / 2
              return (
                <g key={r.key} onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content: <><div className="tt-title">{r.text}</div><div className="tt-row"><b>{r.display}</b><span>{unit}</span></div></> })
                }}>
                  <rect className="hit" x={0} y={i * rowH} width={width} height={rowH} />
                  <foreignObject x={0} y={i * rowH} width={labelW - 12} height={rowH}>
                    <div style={{ height: rowH, display: 'flex', alignItems: 'center', fontSize: 13, fontWeight: 600, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                      {r.href ? <Link to={r.href} style={{ textDecoration: 'none' }}>{r.label}</Link> : r.label}
                    </div>
                  </foreignObject>
                  <line className="axis-line" x1={labelW} x2={labelW} y1={i * rowH + 5} y2={(i + 1) * rowH - 5} />
                  <path d={hbar(labelW, y, Math.max(1, (r.value / max) * plotW), barH)} fill={r.color ?? 'var(--ink)'} />
                  <text x={labelW + (r.value / max) * plotW + 8} y={i * rowH + rowH / 2 + 4} style={{ fill: 'var(--ink)', fontWeight: 600, fontSize: 12 }}>{r.display}</text>
                </g>
              )
            })}
          </svg>
        )}
        <Tooltip tip={tip} />
      </div>
    </ChartFrame>
  )
}
