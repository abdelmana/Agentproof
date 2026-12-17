import shutil

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from .. import catalog, launching, serial, settings
from ..db import get_session, utcnow
from ..deps import get_or_404, workspace_id
from ..models import Issue, Proof, Run, Site, Step
from ..supervisor import supervisor

router = APIRouter(tags=["runs"])


class ReviewIn(BaseModel):
    verdict: str = Field(pattern="^(reussi|echec)$")
    note: str = ""


@router.get("/runs")
def list_runs(site_id: int | None = None, task_id: int | None = None, agent_id: int | None = None,
              launch_id: int | None = None, verdict: str | None = None, status: str | None = None,
              q: str | None = None, page: int = 1, size: int = 50,
              session=Depends(get_session), ws=Depends(workspace_id)):
    query = select(Run).where(Run.workspace_id == ws)
    for col, value in ((Run.site_id, site_id), (Run.task_id, task_id), (Run.agent_id, agent_id),
                       (Run.launch_id, launch_id), (Run.status, status)):
        if value is not None:
            query = query.where(col == value)
    if verdict:
        codes = verdict.split(",")
        query = query.where(Run.verdict_code.in_(codes) if not verdict.endswith("*")
                            else Run.verdict_code.like(verdict[:-1] + "%"))
    if q:
        query = query.join(Site, Run.site_id == Site.id).where(Site.name.ilike(f"%{q}%"))
    total = session.scalar(select(func.count()).select_from(query.subquery()))
    size = max(1, min(size, 200))
    runs = session.scalars(query.order_by(Run.id.desc()).offset((max(page, 1) - 1) * size).limit(size)).all()
    return {"total": total, "page": page, "size": size, "items": [serial.run_summary(r) for r in runs]}


@router.get("/runs/{run_id}")
def get_run(run_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    run = get_or_404(session, Run, run_id, ws)
    steps = session.scalars(select(Step).where(Step.run_id == run_id).order_by(Step.n)).all()
    proofs = session.scalars(select(Proof).where(Proof.run_id == run_id).order_by(Proof.idx)).all()
    issues = session.scalars(select(Issue).where(Issue.run_id == run_id)).all()
    order = {"bloquant": 0, "élevé": 1, "moyen": 2}
    position = None
    if run.status == "queued":
        position = session.scalar(select(func.count(Run.id)).where(
            Run.status == "queued", (Run.priority < run.priority) |
            ((Run.priority == run.priority) & (Run.queued_at <= run.queued_at)))) or 1
    snap = run.task_snapshot or {}
    return {
        **serial.run_summary(run),
        "queue_position": position,
        "objective": snap.get("objective", ""), "agent_instruction": snap.get("instruction", ""),
        "start_url": snap.get("start_url", ""), "safety_level": snap.get("safety_level", ""),
        "outcome": {"fin": run.outcome_fin, "motif": run.outcome_motif, "details": run.outcome_details},
        "judge": {"verdict": run.judge_verdict, "confidence": run.judge_confidence, "goal": run.judge_goal,
                  "reasoning": run.judge_reasoning, "note": run.judge_note, "model_id": run.judge_model_id}
        if run.judge_verdict else None,
        "criteria": {"ok": run.criteria_ok, "check": run.check or {},
                     "url_contains": snap.get("success_url_contains", ""),
                     "text_contains": snap.get("success_text_contains", [])},
        "tokens": {"agent_in": run.in_tokens, "agent_out": run.out_tokens,
                   "judge_in": run.judge_in_tokens, "judge_out": run.judge_out_tokens},
        "final_url": run.final_url,
        "video": serial.media(run.id, run.video),
        "end_card_seconds": settings.cfg()["report"]["end_card_seconds"],
        "steps": [serial.step(st, run.id) for st in steps],
        "proofs": [serial.proof(p, run.id) for p in proofs],
        "issues": sorted((serial.issue(i) for i in issues), key=lambda i: (order.get(i["severity"], 3), i["page"])),
    }


@router.get("/runs/{run_id}/steps")
def run_steps(run_id: int, after: int = 0, session=Depends(get_session), ws=Depends(workspace_id)):
    run = get_or_404(session, Run, run_id, ws)
    steps = session.scalars(select(Step).where(Step.run_id == run_id, Step.n > after).order_by(Step.n)).all()
    return {"status": run.status, "n_steps": run.n_steps, "cost_usd": round(run.cost_usd or 0, 4),
            "verdict_code": run.verdict_code, "steps": [serial.step(st, run_id) for st in steps]}


@router.post("/runs/{run_id}/cancel")
def cancel_run(run_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    run = get_or_404(session, Run, run_id, ws)
    if run.status == "queued":
        run.status, run.verdict_code, run.verdict_label, run.finished_at = "canceled", "annule", catalog.VERDICTS["annule"], utcnow()
    elif run.status == "running":
        run.cancel_requested, run.cancel_requested_at = True, utcnow()
    launching.refresh_launch_status(session, run.launch_id)
    return {"ok": True, "status": run.status}


@router.post("/runs/{run_id}/retry", status_code=201)
def retry_run(run_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    run = get_or_404(session, Run, run_id, ws)
    copy = Run(workspace_id=ws, launch_id=run.launch_id, site_id=run.site_id, task_id=run.task_id, agent_id=run.agent_id,
               attempt=run.attempt, status="queued", priority=4, task_snapshot=run.task_snapshot,
               agent_snapshot=run.agent_snapshot)
    session.add(copy)
    session.flush()
    launching.refresh_launch_status(session, run.launch_id)
    return {"id": copy.id}


@router.post("/runs/{run_id}/review")
def review_run(run_id: int, body: ReviewIn, session=Depends(get_session), ws=Depends(workspace_id)):
    """Human review of a "Needs review" run: it becomes Success or Failed and counts in the score."""
    run = get_or_404(session, Run, run_id, ws)
    if run.status != "done":
        raise HTTPException(400, "Only a finished run can be reviewed.")
    run.verdict_code = "reussi" if body.verdict == "reussi" else "echec_revu"
    run.verdict_label = catalog.VERDICTS[run.verdict_code]
    run.success, run.verdict_by = body.verdict == "reussi", "humain"
    if body.note:
        run.judge_note = (run.judge_note + "\n" if run.judge_note else "") + f"Human review: {body.note}"
    return serial.run_summary(run)


@router.delete("/runs/{run_id}")
def delete_run(run_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    run = get_or_404(session, Run, run_id, ws)
    if run.status == "running":
        raise HTTPException(400, "Cancel the run before deleting it.")
    for model in (Step, Proof, Issue):
        for obj in session.scalars(select(model).where(model.run_id == run_id)).all():
            session.delete(obj)
    launch_id = run.launch_id
    session.delete(run)
    session.flush()
    shutil.rmtree(settings.media_dir(ws, run_id), ignore_errors=True)
    launching.refresh_launch_status(session, launch_id)
    return {"ok": True}


@router.get("/queue")
def queue(session=Depends(get_session), ws=Depends(workspace_id)):
    running = session.scalars(select(Run).where(Run.workspace_id == ws, Run.status == "running")).all()
    queued = session.scalars(select(Run).where(Run.workspace_id == ws, Run.status == "queued")
                             .order_by(Run.priority, Run.queued_at, Run.id).limit(50)).all()
    queued_total = session.scalar(select(func.count(Run.id)).where(Run.workspace_id == ws, Run.status == "queued"))
    return {**supervisor.state(), "budget": launching.spend(session, ws),
            "running": [serial.run_summary(r) for r in running],
            "queued": [{**serial.run_summary(r), "position": i + 1} for i, r in enumerate(queued)],
            "queued_total": queued_total}


@router.post("/queue/pause")
def pause_queue():
    supervisor.paused = True
    return supervisor.state()


@router.post("/queue/resume")
def resume_queue():
    supervisor.paused = False
    return supervisor.state()
