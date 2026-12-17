"""JSON serialization of portal objects (dates in UTC with a Z suffix)."""
from crashtest.audit import RULES, rule

from . import catalog


def iso(dt):
    return dt.isoformat(timespec="seconds") + "Z" if dt else None


def media(run_id, name):
    return f"/media/{run_id}/{name}" if name else None


def site(s, **extra):
    return {"id": s.id, "name": s.name, "base_url": s.base_url, "kind": s.kind, "ownership": s.ownership,
            "demo_traps": s.demo_traps, "notes": s.notes, "created_at": iso(s.created_at),
            "archived": s.archived_at is not None, **extra}


def task(t, **extra):
    return {"id": t.id, "site_id": t.site_id, "site": t.site.name if t.site else None, "name": t.name,
            "template": t.template, "start_url": t.start_url, "instruction": t.instruction, "test_data": t.test_data or {},
            "success_url_contains": t.success_url_contains, "success_text_contains": t.success_text_contains or [],
            "safety_level": t.safety_level, "safety_label": catalog.SAFETY_LEVELS[t.safety_level]["label"],
            "stop_point": t.stop_point, "importance": t.importance, "max_steps": t.max_steps,
            "runs_per_agent": t.runs_per_agent, "agent_ids": t.agent_ids or [],
            "consent_by": t.consent_by, "consent_date": t.consent_date, "consent_expires": t.consent_expires,
            "own_email_ack": t.own_email_ack, "created_at": iso(t.created_at), "updated_at": iso(t.updated_at),
            "archived": t.archived_at is not None, **extra}


def agent(a, **extra):
    return {"id": a.id, "name": a.name, "provider": a.provider, "model_id": a.model_id, "screenshot": a.screenshot, "max_tokens": a.max_tokens,
            "price_in": a.price_in, "price_out": a.price_out, "enabled": a.enabled, "source": a.source,
            "perception": "vision" if a.screenshot else "text only", "archived": a.archived_at is not None, **extra}


def schedule(sch, next_run=None, **extra):
    return {"id": sch.id, "name": sch.name, "cron": sch.cron, "timezone": sch.timezone, "enabled": sch.enabled,
            "runs_per_pair": sch.runs_per_pair, "task_ids": sch.task_ids or [], "agent_ids": sch.agent_ids or [],
            "paused_reason": sch.paused_reason, "paused_at": iso(sch.paused_at),
            "last_fired_at": iso(sch.last_fired_at), "last_fire_status": sch.last_fire_status,
            "next_run_at": next_run.isoformat() if next_run else None, "created_at": iso(sch.created_at), **extra}


def launch(l, **extra):
    return {"id": l.id, "trigger": l.trigger, "schedule_id": l.schedule_id, "label": l.label, "status": l.status,
            "estimated_cost": l.estimated_cost, "created_at": iso(l.created_at), "finished_at": iso(l.finished_at), **extra}


def run_summary(r):
    snap = r.agent_snapshot or {}
    return {
        "id": r.id, "launch_id": r.launch_id, "status": r.status, "attempt": r.attempt, "retry_of": r.retry_of,
        "site_id": r.site_id, "site": r.site.name if r.site else "", "site_kind": r.site.kind if r.site else "",
        "task_id": r.task_id, "task": (r.task_snapshot or {}).get("name") or (r.task.name if r.task else ""),
        "agent_id": r.agent_id, "agent": snap.get("name") or (r.agent.name if r.agent else ""),
        "model_id": snap.get("model_id", ""), "provider": snap.get("provider", ""), "perception": "vision" if snap.get("screenshot", True) else "text only",
        "verdict_code": r.verdict_code, "verdict_label": catalog.VERDICTS.get(r.verdict_code) or r.verdict_label or "",
        "verdict_by": r.verdict_by, "judge_confidence": r.judge_confidence, "disagreement": r.disagreement,
        "n_steps": r.n_steps, "max_steps": (r.task_snapshot or {}).get("max_steps"),
        "cost_usd": round(r.cost_usd or 0, 4), "duration_s": r.duration_s,
        "queued_at": iso(r.queued_at), "started_at": iso(r.started_at), "finished_at": iso(r.finished_at),
        "heartbeat_at": iso(r.heartbeat_at), "cancel_requested": r.cancel_requested, "error": r.error,
        "final_capture": media(r.id, r.final_capture),
    }


def step(st, run_id):
    return {"n": st.n, "url": st.url, "action": st.action, "params": st.params or {}, "reason": st.reason,
            "result": st.result, "is_error": st.is_error, "duration_s": st.duration_s, "t_start": st.t_start,
            "screenshot": media(run_id, st.screenshot)}


def proof(p, run_id):
    return {"idx": p.idx, "source": p.source, "quote": p.quote, "explanation": p.explanation, "verified": p.verified,
            "found_in": p.found_in, "step_n": p.step_n, "capture": media(run_id, p.capture)}


def issue_text(kind_code, label, advice):
    """Current (English) label and advice for an issue, even when the stored row is in French."""
    current = catalog.ISSUE_KIND_LABELS.get(kind_code)
    if current:
        return current, RULES[current][1]
    known = rule(label)
    return label, (known[1] if known else advice)


def issue(i):
    label, advice = issue_text(i.kind_code, i.kind_label, i.advice)
    return {"page": i.page_path, "kind": i.kind_code, "label": label, "element": i.element, "sample": i.sample,
            "occurrences": i.occurrences, "severity": i.severity, "advice": advice}
