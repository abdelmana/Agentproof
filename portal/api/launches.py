from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from .. import catalog, launching, serial
from ..db import get_session, utcnow
from ..deps import get_or_404, workspace_id
from ..models import Launch, Run

router = APIRouter(tags=["campaigns"])


class LaunchIn(BaseModel):
    task_ids: list[int] = Field(min_length=1)
    agent_ids: list[int] = Field(min_length=1)
    runs_per_pair: int = Field(default=1, ge=1, le=10)
    label: str = ""
    confirm_cost: bool = False


def _error(exc: launching.LaunchError):
    return JSONResponse(status_code=exc.status, content={"detail": str(exc), "code": exc.code, **exc.extra})


@router.post("/launches/estimate")
def estimate(body: LaunchIn, session=Depends(get_session), ws=Depends(workspace_id)):
    try:
        p = launching.plan(session, ws, body.task_ids, body.agent_ids, body.runs_per_pair)
    except launching.LaunchError as exc:
        return _error(exc)
    return {k: v for k, v in p.items() if k not in ("tasks", "agents")}


@router.post("/launches", status_code=201)
def create(body: LaunchIn, session=Depends(get_session), ws=Depends(workspace_id)):
    try:
        launch = launching.create_launch(session, ws, body.task_ids, body.agent_ids, body.runs_per_pair,
                                         label=body.label, confirm_cost=body.confirm_cost)
    except launching.LaunchError as exc:
        return _error(exc)
    first = session.scalar(select(func.min(Run.id)).where(Run.launch_id == launch.id))
    return serial.launch(launch, first_run_id=first)


@router.get("/launches")
def list_launches(limit: int = 50, session=Depends(get_session), ws=Depends(workspace_id)):
    launches = session.scalars(select(Launch).where(Launch.workspace_id == ws)
                               .order_by(Launch.id.desc()).limit(min(limit, 200))).all()
    counts = {}
    for launch_id, status, code, cost in session.execute(
            select(Run.launch_id, Run.status, Run.verdict_code, Run.cost_usd)
            .where(Run.launch_id.in_([l.id for l in launches]))).all():
        c = counts.setdefault(launch_id, {"runs": 0, "done": 0, "ok": 0, "cost": 0.0})
        c["runs"] += 1
        c["done"] += status in ("done", "error", "canceled")
        c["ok"] += code == "reussi"
        c["cost"] += cost or 0
    return [serial.launch(l, **counts.get(l.id, {"runs": 0, "done": 0, "ok": 0, "cost": 0.0})) for l in launches]


@router.get("/launches/{launch_id}")
def get_launch(launch_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    launch = get_or_404(session, Launch, launch_id, ws)
    runs = session.scalars(select(Run).where(Run.launch_id == launch_id).order_by(Run.id)).all()
    return serial.launch(launch, runs=[serial.run_summary(r) for r in runs])


@router.post("/launches/{launch_id}/cancel")
def cancel(launch_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    get_or_404(session, Launch, launch_id, ws)
    for run in session.scalars(select(Run).where(Run.launch_id == launch_id, Run.status.in_(["queued", "running"]))).all():
        if run.status == "queued":
            run.status, run.verdict_code, run.verdict_label = "canceled", "annule", catalog.VERDICTS["annule"]
            run.finished_at = utcnow()
        else:
            run.cancel_requested, run.cancel_requested_at = True, utcnow()
    launching.refresh_launch_status(session, launch_id)
    return {"ok": True}
