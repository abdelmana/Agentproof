"""Dashboards: aggregates, agent-readiness score, regressions.

Business rules:
- a rate only counts valid runs (no technical errors, no "needs review", no cancelled runs);
- every rate comes with n and a 90% Wilson interval;
- reliability: < 3 runs "indicatif" (indicative), 3-4 "fiable" (reliable), >= 5 "publiable" (publishable).
"""
import math
from collections import Counter, defaultdict
from statistics import mean, median
from zoneinfo import ZoneInfo

from sqlalchemy import select

from . import catalog, serial, settings
from .db import utcnow
from .models import Agent, Issue, Launch, Proof, Run, Site, Task

PARIS = ZoneInfo(settings.TIMEZONE)
Z90 = 1.645


def wilson(k, n, z=Z90):
    if n == 0:
        return None, None
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return round(max(0.0, centre - half) * 100, 1), round(min(1.0, centre + half) * 100, 1)


def reliability(n):
    return "indicatif" if n < 3 else ("fiable" if n < 5 else "publiable")


def grade(score):
    if score is None:
        return None
    return "A" if score >= 85 else "B" if score >= 70 else "C" if score >= 50 else "D" if score >= 30 else "E"


# --- extraction -----------------------------------------------------------------
def fetch(session, ws, days=30, site_id=None, agent_id=None, task_id=None, exclude_demo=False, trigger=None,
          start_offset_days=0):
    """Finished runs of the window, flattened (dicts)."""
    q = (select(Run, Site, Task, Agent, Launch)
         .join(Site, Run.site_id == Site.id).join(Task, Run.task_id == Task.id)
         .join(Agent, Run.agent_id == Agent.id).join(Launch, Run.launch_id == Launch.id)
         .where(Run.workspace_id == ws, Run.status.in_(["done", "error"])))
    if days:
        end = utcnow() - _days(start_offset_days)
        q = q.where(Run.finished_at >= end - _days(int(days)), Run.finished_at < end)
    if site_id:
        q = q.where(Run.site_id == site_id)
    if agent_id:
        q = q.where(Run.agent_id == agent_id)
    if task_id:
        q = q.where(Run.task_id == task_id)
    if exclude_demo:
        q = q.where(Site.kind != "demo")
    if trigger:
        q = q.where(Launch.trigger == trigger)
    rows = []
    for run, site, task, agent, launch in session.execute(q.order_by(Run.finished_at)).all():
        rows.append({
            "id": run.id, "site_id": site.id, "site": site.name, "site_kind": site.kind,
            "task_id": task.id, "task": task.name, "template": task.template, "importance": task.importance,
            "max_steps": task.max_steps or settings.cfg()["run"]["max_steps"],
            "agent_id": agent.id, "agent": agent.name, "model_id": agent.model_id,
            "launch_id": launch.id, "trigger": launch.trigger, "schedule_id": launch.schedule_id,
            "verdict": run.verdict_code or "erreur_technique", "cost": run.cost_usd or 0.0,
            "steps": run.n_steps, "duration": run.duration_s or 0.0, "finished_at": run.finished_at,
            "judge": run.judge_verdict, "disagreement": run.disagreement,
        })
    if rows:
        ids = [r["id"] for r in rows]
        verified = {rid for (rid,) in session.execute(
            select(Proof.run_id).where(Proof.run_id.in_(ids), Proof.verified.is_(True)).distinct()).all()}
        for r in rows:
            r["verified_proof"] = r["id"] in verified
    return rows


def _days(n):
    from datetime import timedelta
    return timedelta(days=n)


# --- aggregates -------------------------------------------------------------------
def aggregate(rows):
    valid = [r for r in rows if r["verdict"] in catalog.VALID_VERDICTS]
    ok = [r for r in valid if r["verdict"] == "reussi"]
    lo, hi = wilson(len(ok), len(valid))
    failures = Counter(r["verdict"] for r in valid if r["verdict"] != "reussi")
    cost = sum(r["cost"] for r in rows)
    return {
        "runs": len(rows), "valid": len(valid), "ok": len(ok),
        "rate": round(100 * len(ok) / len(valid), 1) if valid else None,
        "ci_low": lo, "ci_high": hi, "reliability": reliability(len(valid)),
        "false_success": sum(1 for r in rows if r["verdict"] == "fausse_reussite"),
        "to_review": sum(1 for r in rows if r["verdict"] == "a_verifier"),
        "tech_errors": sum(1 for r in rows if r["verdict"] == "erreur_technique"),
        "cost": round(cost, 4),
        "cost_per_success": round(cost / len(ok), 4) if ok else None,
        "avg_steps": round(mean(r["steps"] for r in rows), 1) if rows else None,
        "median_steps": median(r["steps"] for r in ok) if ok else None,
        "avg_duration": round(mean(r["duration"] for r in rows), 1) if rows else None,
        "verdict_mix": dict(Counter(r["verdict"] for r in rows)),
        "dominant_failure": failures.most_common(1)[0][0] if failures else None,
    }


def overview(session, ws, **filters):
    rows = fetch(session, ws, **filters)
    days = filters.get("days") or 30
    prev = fetch(session, ws, **{**filters, "start_offset_days": int(days)}) if filters.get("days") else []
    cur, before = aggregate(rows), aggregate(prev)
    judged = [r for r in rows if r["judge"]]
    blockers = Counter(r["verdict"] for r in rows if r["verdict"].startswith("bloque_"))
    return {
        **cur,
        "previous": {k: before[k] for k in ("runs", "rate", "cost", "valid")},
        "verified_share": round(100 * sum(r["verified_proof"] for r in judged) / len(judged), 1) if judged else None,
        "disagreements": sum(1 for r in rows if r["disagreement"]),
        "top_blocker": blockers.most_common(1)[0][0] if blockers else None,
        "top_blocker_count": blockers.most_common(1)[0][1] if blockers else 0,
    }


DIMENSIONS = {
    "agent": ("agent_id", "agent"), "site": ("site_id", "site"), "task": ("task_id", "task"),
    "template": ("template", "template"), "trigger": ("trigger", "trigger"), "verdict": ("verdict", "verdict"),
    "model": ("model_id", "model_id"),
}


def breakdown(session, ws, dimension="agent", **filters):
    key, label = DIMENSIONS[dimension]
    groups = defaultdict(list)
    for r in fetch(session, ws, **filters):
        groups[(r[key], r[label])].append(r)
    out = [{"key": k, "label": catalog.VERDICTS.get(lbl, lbl) if dimension == "verdict" else lbl, **aggregate(rs)}
           for (k, lbl), rs in groups.items()]
    return sorted(out, key=lambda g: (-(g["rate"] if g["rate"] is not None else -1), -g["runs"]))


def timeseries(session, ws, bucket="day", group_by=None, **filters):
    series = defaultdict(lambda: defaultdict(list))
    labels = {}
    for r in fetch(session, ws, **filters):
        local = r["finished_at"].replace(tzinfo=ZoneInfo("UTC")).astimezone(PARIS).date()
        if bucket == "week":
            local = local.fromordinal(local.toordinal() - local.weekday())
        gkey = r[DIMENSIONS[group_by][0]] if group_by else "tout"
        labels[gkey] = r[DIMENSIONS[group_by][1]] if group_by else "All runs"
        series[gkey][local.isoformat()].append(r)
    return [{"key": g, "label": labels[g],
             "points": [{"date": d, **{k: v for k, v in aggregate(rs).items()
                                       if k in ("runs", "valid", "ok", "rate", "cost")}}
                        for d, rs in sorted(pts.items())]}
            for g, pts in series.items()]


def matrix(session, ws, rows="task", cols="agent", **filters):
    rk, rl = DIMENSIONS[rows]
    ck, cl = DIMENSIONS[cols]
    cells, row_labels, col_labels = defaultdict(list), {}, {}
    for r in fetch(session, ws, **filters):
        cells[(r[rk], r[ck])].append(r)
        row_labels[r[rk]], col_labels[r[ck]] = r[rl], r[cl]
    return {
        "rows": [{"key": k, "label": v} for k, v in row_labels.items()],
        "cols": [{"key": k, "label": v} for k, v in col_labels.items()],
        "cells": [{"row": a, "col": b, **{k: v for k, v in aggregate(rs).items()
                                          if k in ("runs", "valid", "ok", "rate", "reliability", "dominant_failure",
                                                   "median_steps", "cost_per_success", "avg_duration")}}
                  for (a, b), rs in cells.items()],
    }


def issues(session, ws, **filters):
    rows = fetch(session, ws, **filters)
    run_ids = [r["id"] for r in rows]
    by_run = {r["id"]: r for r in rows}
    if not run_ids:
        return {"kinds": [], "by_site": []}
    found = session.scalars(select(Issue).where(Issue.run_id.in_(run_ids))).all()
    kinds, matrix_cells = {}, defaultdict(lambda: {"occurrences": 0, "runs": set()})
    for issue in found:
        label, advice = serial.issue_text(issue.kind_code, issue.kind_label, issue.advice)
        k = kinds.setdefault(issue.kind_code, {"kind": issue.kind_code, "label": label,
                                               "severity": issue.severity, "advice": advice,
                                               "sites": set(), "runs": set(), "occurrences": 0, "examples": []})
        site = by_run[issue.run_id]["site"]
        k["sites"].add(site)
        k["runs"].add(issue.run_id)
        k["occurrences"] += issue.occurrences
        if len(k["examples"]) < 6 and not any(e["element"] == issue.element and e["site"] == site for e in k["examples"]):
            k["examples"].append({"site": site, "page": issue.page_path, "element": issue.element,
                                  "sample": issue.sample, "run_id": issue.run_id})
        cell = matrix_cells[(issue.kind_code, by_run[issue.run_id]["site_id"], site)]
        cell["occurrences"] += issue.occurrences
        cell["runs"].add(issue.run_id)
    order = {"bloquant": 0, "élevé": 1, "moyen": 2}
    kinds_out = sorted(({**k, "sites": sorted(k["sites"]), "runs": len(k["runs"])} for k in kinds.values()),
                       key=lambda k: (order.get(k["severity"], 3), -k["runs"]))
    return {"kinds": kinds_out,
            "by_site": [{"kind": kc, "site_id": sid, "site": sname, "occurrences": c["occurrences"], "runs": len(c["runs"])}
                        for (kc, sid, sname), c in matrix_cells.items()]}


# --- agent-readiness score ------------------------------------------------------------------
def _task_score(rows, issues_by_run, best_steps):
    """80 × success + 10 × efficiency + 10 × (1 − issue penalty), capped at 49 if a blocking issue is unresolved."""
    valid = [r for r in rows if r["verdict"] in catalog.VALID_VERDICTS]
    if not valid:
        return None
    ok = [r for r in valid if r["verdict"] == "reussi"]
    rate = len(ok) / len(valid)
    ref = median(best_steps[:3]) if best_steps else 0.5 * valid[0]["max_steps"]
    eff = mean(min(1.0, ref / max(r["steps"], 1)) for r in ok) if ok else 0.0
    distinct = {(i.kind_code, i.page_path): i.severity for r in valid for i in issues_by_run.get(r["id"], [])}
    penalty = min(1.0, sum(catalog.SEVERITY_WEIGHT.get(sev, 0) for sev in distinct.values()))
    score = 80 * rate + 10 * eff + 10 * (1 - penalty)
    latest = valid[-1]
    if any(i.severity == "bloquant" for i in issues_by_run.get(latest["id"], [])):
        score = min(score, 49)
    return round(score, 1)


def scores(session, ws, **filters):
    rows = fetch(session, ws, **filters)
    if not rows:
        return []
    issues_by_run = defaultdict(list)
    for issue in session.scalars(select(Issue).where(Issue.run_id.in_([r["id"] for r in rows]))).all():
        issues_by_run[issue.run_id].append(issue)
    best = defaultdict(list)
    for task_id, steps in session.execute(select(Run.task_id, Run.n_steps).where(
            Run.workspace_id == ws, Run.verdict_code == "reussi").order_by(Run.n_steps)).all():
        best[task_id].append(steps)

    by_site = defaultdict(lambda: defaultdict(list))
    for r in rows:
        by_site[(r["site_id"], r["site"], r["site_kind"])][(r["task_id"], r["task"], r["importance"])].append(r)

    out = []
    for (site_id, site, kind), tasks in by_site.items():
        task_rows, weighted, weights = [], 0.0, 0
        for (task_id, task, importance), trs in tasks.items():
            score = _task_score(trs, issues_by_run, best[task_id])
            agg = aggregate(trs)
            regression = _regression(trs, issues_by_run, best[task_id])
            task_rows.append({"task_id": task_id, "task": task, "importance": importance, "score": score,
                              "grade": grade(score), "regression": regression,
                              **{k: agg[k] for k in ("runs", "valid", "rate", "reliability", "to_review")}})
            if score is not None:
                weighted += score * importance
                weights += importance
        site_rows = [r for trs in tasks.values() for r in trs]
        agg = aggregate(site_rows)
        site_score = round(weighted / weights, 1) if weights else None
        out.append({
            "site_id": site_id, "site": site, "kind": kind, "score": site_score, "grade": grade(site_score),
            "provisional": agg["runs"] > 0 and agg["to_review"] / agg["runs"] > 0.2,
            "tasks": task_rows, "regressions": sum(1 for t in task_rows if t["regression"]),
            "trend": _site_trend(site_rows, issues_by_run, best),
            **{k: agg[k] for k in ("runs", "valid", "rate", "ci_low", "ci_high", "reliability", "false_success", "cost")},
            "last_run_at": max(r["finished_at"] for r in site_rows),
        })
    return sorted(out, key=lambda s: -(s["score"] if s["score"] is not None else -1))


def _launch_scores(rows, issues_by_run, best_steps):
    by_launch = defaultdict(list)
    for r in rows:
        by_launch[r["launch_id"]].append(r)
    out = []
    for launch_id in sorted(by_launch):
        lr = by_launch[launch_id]
        out.append((launch_id, _task_score(lr, issues_by_run, best_steps), lr))
    return [x for x in out if x[1] is not None]


def _regression(rows, issues_by_run, best_steps):
    """Regression: the latest campaign loses >= 15 points against the median of the previous 3,
    or a false success appears where there was none."""
    hist = _launch_scores(rows, issues_by_run, best_steps)
    if len(hist) < 2:
        return None
    last_id, last_score, last_rows = hist[-1]
    previous = hist[-4:-1]
    base = median(s for _, s, _ in previous)
    if base - last_score >= 15:
        return {"type": "score", "message": f"Score {last_score:.0f} vs {base:.0f} (median of the previous campaigns)",
                "launch_id": last_id}
    if any(r["verdict"] == "fausse_reussite" for r in last_rows) and \
            not any(r["verdict"] == "fausse_reussite" for _, _, rs in previous for r in rs):
        return {"type": "fausse_reussite", "message": "New false success", "launch_id": last_id}
    return None


def _site_trend(rows, issues_by_run, best):
    by_day = defaultdict(list)
    for r in rows:
        day = r["finished_at"].replace(tzinfo=ZoneInfo("UTC")).astimezone(PARIS).date().isoformat()
        by_day[day].append(r)
    points = []
    for day in sorted(by_day):
        per_task = defaultdict(list)
        for r in by_day[day]:
            per_task[(r["task_id"], r["importance"])].append(r)
        scored = [(_task_score(trs, issues_by_run, best[tid]), imp) for (tid, imp), trs in per_task.items()]
        scored = [(s, w) for s, w in scored if s is not None]
        if scored:
            points.append({"date": day, "score": round(sum(s * w for s, w in scored) / sum(w for _, w in scored), 1)})
    return points


def costs(session, ws, **filters):
    rows = fetch(session, ws, **filters)
    per_day = defaultdict(float)
    per_agent, per_trigger = defaultdict(float), defaultdict(float)
    for r in rows:
        day = r["finished_at"].replace(tzinfo=ZoneInfo("UTC")).astimezone(PARIS).date().isoformat()
        per_day[day] += r["cost"]
        per_agent[r["agent"]] += r["cost"]
        per_trigger[r["trigger"]] += r["cost"]
    return {"per_day": [{"date": d, "cost": round(c, 4)} for d, c in sorted(per_day.items())],
            "per_agent": [{"label": k, "cost": round(v, 4)} for k, v in sorted(per_agent.items(), key=lambda x: -x[1])],
            "per_trigger": [{"label": k, "cost": round(v, 4)} for k, v in per_trigger.items()],
            "total": round(sum(r["cost"] for r in rows), 4)}
