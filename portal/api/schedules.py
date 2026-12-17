from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import launching, scheduler, serial, settings
from ..db import get_session, session_scope
from ..deps import get_or_404, workspace_id
from ..models import Agent, Schedule, Task

router = APIRouter(tags=["planifications"])


class ScheduleIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    cron: str = Field(min_length=9, max_length=120)
    timezone: str = settings.TIMEZONE
    enabled: bool = True
    runs_per_pair: int = Field(default=1, ge=1, le=10)
    task_ids: list[int] = Field(min_length=1)
    agent_ids: list[int] = Field(min_length=1)


class SchedulePatch(BaseModel):
    name: str | None = None
    cron: str | None = None
    timezone: str | None = None
    enabled: bool | None = None
    runs_per_pair: int | None = Field(default=None, ge=1, le=10)
    task_ids: list[int] | None = None
    agent_ids: list[int] | None = None


def _validate(cron, tz):
    try:
        scheduler.trigger_for(cron, tz)
    except scheduler.CronError as exc:
        raise HTTPException(422, str(exc))


def _monthly(session, ws, cron, tz, task_ids, agent_ids, runs_per_pair):
    fires = scheduler.fires_per_month(cron, tz)
    try:
        p = launching.plan(session, ws, task_ids, agent_ids, runs_per_pair)
        per_fire, runs = p["likely_usd"], p["runs"]
    except launching.LaunchError:
        per_fire, runs = 0.0, 0
    return {"fires_per_month": fires, "runs_per_fire": runs, "cost_per_fire": round(per_fire, 3),
            "monthly_runs": fires * runs, "monthly_cost": round(fires * per_fire, 2)}


def _out(session, ws, sch):
    tasks = session.scalars(select(Task).where(Task.id.in_(sch.task_ids or []))).all()
    agents = session.scalars(select(Agent).where(Agent.id.in_(sch.agent_ids or []))).all()
    try:
        monthly = _monthly(session, ws, sch.cron, sch.timezone, sch.task_ids, sch.agent_ids, sch.runs_per_pair)
    except scheduler.CronError:
        monthly = None
    return serial.schedule(sch, scheduler.next_run_time(sch.id), description=scheduler.describe(sch.cron),
                           tasks=[{"id": t.id, "name": t.name, "site": t.site.name} for t in tasks],
                           agents=[{"id": a.id, "name": a.name} for a in agents], monthly=monthly)


@router.get("/schedules/preview")
def preview(cron: str, tz: str = settings.TIMEZONE, task_ids: list[int] = Query(default=[]),
            agent_ids: list[int] = Query(default=[]), runs_per_pair: int = 1,
            session=Depends(get_session), ws=Depends(workspace_id)):
    try:
        fires = scheduler.next_fires(cron, tz, 5)
    except scheduler.CronError as exc:
        return {"valid": False, "error": str(exc)}
    out = {"valid": True, "description": scheduler.describe(cron), "next": [f.isoformat() for f in fires]}
    if task_ids and agent_ids:
        out["monthly"] = _monthly(session, ws, cron, tz, task_ids, agent_ids, runs_per_pair)
    return out


@router.get("/schedules")
def list_schedules(session=Depends(get_session), ws=Depends(workspace_id)):
    return [_out(session, ws, s) for s in session.scalars(select(Schedule).where(Schedule.workspace_id == ws)
                                                        .order_by(Schedule.name)).all()]


@router.post("/schedules", status_code=201)
def create_schedule(body: ScheduleIn, session=Depends(get_session), ws=Depends(workspace_id)):
    _validate(body.cron, body.timezone)
    sch = Schedule(workspace_id=ws, **body.model_dump())
    session.add(sch)
    session.flush()
    session.commit()
    scheduler.upsert(sch)
    return _out(session, ws, sch)


@router.patch("/schedules/{schedule_id}")
def update_schedule(schedule_id: int, body: SchedulePatch, session=Depends(get_session), ws=Depends(workspace_id)):
    sch = get_or_404(session, Schedule, schedule_id, ws)
    data = body.model_dump(exclude_unset=True)
    _validate(data.get("cron", sch.cron), data.get("timezone", sch.timezone))
    for key, value in data.items():
        setattr(sch, key, value)
    session.commit()
    scheduler.upsert(sch)
    return _out(session, ws, sch)


@router.post("/schedules/{schedule_id}/toggle")
def toggle(schedule_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    sch = get_or_404(session, Schedule, schedule_id, ws)
    sch.enabled = not sch.enabled
    if sch.enabled:
        sch.paused_reason, sch.paused_at = "", None
    session.commit()
    scheduler.upsert(sch)
    return _out(session, ws, sch)


@router.post("/schedules/{schedule_id}/run-now")
def run_now(schedule_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    get_or_404(session, Schedule, schedule_id, ws)
    session.commit()
    launch_id = scheduler.fire(schedule_id, manual=True)
    with session_scope() as s:
        status = s.get(Schedule, schedule_id).last_fire_status
    return {"launch_id": launch_id, "status": status}


@router.delete("/schedules/{schedule_id}")
def delete_schedule(schedule_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    sch = get_or_404(session, Schedule, schedule_id, ws)
    scheduler.remove(sch.id)
    session.delete(sch)
    return {"ok": True}
