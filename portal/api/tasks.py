from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import catalog, launching, safety, serial, settings
from ..db import get_session, utcnow
from ..deps import get_or_404, workspace_id
from ..models import Agent, Site, Task

router = APIRouter(tags=["tâches"])
SAFETY = "^(lecture_seule|jusqu_au_seuil|transactionnel)$"


class TaskIn(BaseModel):
    site_id: int
    name: str = Field(min_length=1, max_length=160)
    template: str = "libre"
    start_url: str = Field(min_length=1, max_length=500)
    instruction: str = Field(min_length=3)
    test_data: dict[str, str] = {}
    success_url_contains: str = ""
    success_text_contains: list[str] = []
    safety_level: str = Field(default="lecture_seule", pattern=SAFETY)
    stop_point: str = ""
    importance: int = Field(default=1, ge=1, le=2)
    max_steps: int | None = Field(default=None, ge=3, le=60)
    runs_per_agent: int = Field(default=1, ge=1, le=10)
    agent_ids: list[int] = []
    consent_by: str = ""
    consent_date: str = ""
    consent_expires: str = ""
    own_email_ack: bool = False


class TaskPatch(BaseModel):
    name: str | None = None
    template: str | None = None
    start_url: str | None = None
    instruction: str | None = None
    test_data: dict[str, str] | None = None
    success_url_contains: str | None = None
    success_text_contains: list[str] | None = None
    safety_level: str | None = Field(default=None, pattern=SAFETY)
    stop_point: str | None = None
    importance: int | None = Field(default=None, ge=1, le=2)
    max_steps: int | None = Field(default=None, ge=3, le=60)
    runs_per_agent: int | None = Field(default=None, ge=1, le=10)
    agent_ids: list[int] | None = None
    consent_by: str | None = None
    consent_date: str | None = None
    consent_expires: str | None = None
    own_email_ack: bool | None = None


def _check(session, task, ws):
    if task.template not in catalog.TEMPLATE_IDS:
        raise HTTPException(422, "Modèle de tâche inconnu.")
    valid = {a for (a,) in session.execute(select(Agent.id).where(Agent.workspace_id == ws,
                                                                    Agent.archived_at.is_(None))).all()}
    task.agent_ids = [a for a in task.agent_ids or [] if a in valid]
    task.success_text_contains = [t.strip() for t in task.success_text_contains or [] if t.strip()]
    if task.site.kind != "demo" and "{demo_url}" in task.start_url:
        raise HTTPException(422, "{demo_url} n'est utilisable que sur la boutique démo.")


def _out(task):
    problems = safety.task_problems(task, task.site, settings.cfg()["portal"]["allowed_email_domains"])
    return serial.task(task, problems=problems, agent_instruction=launching.compose_instruction(task))


@router.get("/tasks")
def list_tasks(site_id: int | None = None, session=Depends(get_session), ws=Depends(workspace_id)):
    q = select(Task).where(Task.workspace_id == ws, Task.archived_at.is_(None))
    if site_id:
        q = q.where(Task.site_id == site_id)
    return [_out(t) for t in session.scalars(q.order_by(Task.site_id, Task.name)).all()]


@router.post("/tasks", status_code=201)
def create_task(body: TaskIn, session=Depends(get_session), ws=Depends(workspace_id)):
    site = get_or_404(session, Site, body.site_id, ws)
    task = Task(workspace_id=ws, **body.model_dump())
    task.site = site
    _check(session, task, ws)
    session.add(task)
    session.flush()
    return _out(task)


@router.get("/tasks/{task_id}")
def get_task(task_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    return _out(get_or_404(session, Task, task_id, ws))


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: TaskPatch, session=Depends(get_session), ws=Depends(workspace_id)):
    task = get_or_404(session, Task, task_id, ws)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(task, key, value)
    _check(session, task, ws)
    return _out(task)


@router.post("/tasks/{task_id}/duplicate", status_code=201)
def duplicate_task(task_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    src = get_or_404(session, Task, task_id, ws)
    fields = {c.name: getattr(src, c.name) for c in Task.__table__.columns
              if c.name not in ("id", "created_at", "updated_at", "archived_at")}
    copy = Task(**{**fields, "name": f"{src.name} (copie)"})
    session.add(copy)
    session.flush()
    return _out(copy)


@router.delete("/tasks/{task_id}")
def archive_task(task_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    get_or_404(session, Task, task_id, ws).archived_at = utcnow()
    return {"ok": True}
