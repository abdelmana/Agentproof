import re

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from .. import scheduler, serial, settings, stats
from ..db import get_session, utcnow
from ..deps import get_or_404, workspace_id
from ..models import Run, Schedule, Site, Task

router = APIRouter(tags=["sites"])


class SiteIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    base_url: str = Field(min_length=1, max_length=500)
    ownership: str = Field(default="tiers", pattern="^(tiers|proprietaire)$")
    notes: str = ""
    demo_traps: dict | None = None


class SitePatch(BaseModel):
    name: str | None = None
    base_url: str | None = None
    ownership: str | None = Field(default=None, pattern="^(tiers|proprietaire)$")
    notes: str | None = None
    demo_traps: dict | None = None


class CheckIn(BaseModel):
    url: str


def _normalize(url):
    url = url.strip()
    if url != "{demo_url}" and not re.match(r"^https?://", url):
        url = "https://" + url
    return url.rstrip("/")


@router.get("/sites")
def list_sites(archived: bool = False, session=Depends(get_session), ws=Depends(workspace_id)):
    q = select(Site).where(Site.workspace_id == ws)
    q = q.where(Site.archived_at.isnot(None) if archived else Site.archived_at.is_(None))
    sites = session.scalars(q.order_by(Site.kind.desc(), Site.name)).all()
    scores = {s["site_id"]: s for s in stats.scores(session, ws, days=90)}
    counts = dict(session.execute(select(Task.site_id, func.count(Task.id)).where(
        Task.workspace_id == ws, Task.archived_at.is_(None)).group_by(Task.site_id)).all())
    out = []
    for s in sites:
        sc = scores.get(s.id, {})
        out.append(serial.site(s, tasks=counts.get(s.id, 0), score=sc.get("score"), grade=sc.get("grade"),
                               rate=sc.get("rate"), runs=sc.get("runs", 0), reliability=sc.get("reliability"),
                               regressions=sc.get("regressions", 0), provisional=sc.get("provisional", False),
                               last_run_at=serial.iso(sc.get("last_run_at")), trend=sc.get("trend", [])))
    return out


@router.post("/sites", status_code=201)
def create_site(body: SiteIn, session=Depends(get_session), ws=Depends(workspace_id)):
    site = Site(workspace_id=ws, name=body.name.strip(), base_url=_normalize(body.base_url), ownership=body.ownership,
                notes=body.notes, kind="web")
    session.add(site)
    session.flush()
    return serial.site(site, tasks=0)


@router.post("/sites/check")
def check_site(body: CheckIn):
    """Vérifie que le site répond et récupère son titre (pour pré-remplir le nom)."""
    url = _normalize(body.url)
    if url == "{demo_url}":
        url = settings.cfg()["demo_url"]
    try:
        r = httpx.get(url, timeout=10, follow_redirects=True,
                      headers={"User-Agent": "Mozilla/5.0 (crash-test agents IA ; vérification)"})
    except httpx.HTTPError as exc:
        return {"ok": False, "url": url, "error": f"Le site ne répond pas : {type(exc).__name__}"}
    title = ""
    match = re.search(r"<title[^>]*>(.*?)</title>", r.text[:200000], re.I | re.S)
    if match:
        title = re.sub(r"\s+", " ", match.group(1)).strip()[:160]
    return {"ok": r.status_code < 400, "url": url, "final_url": str(r.url), "status": r.status_code, "title": title}


@router.get("/sites/{site_id}")
def get_site(site_id: int, days: int = 90, session=Depends(get_session), ws=Depends(workspace_id)):
    site = get_or_404(session, Site, site_id, ws)
    tasks = session.scalars(select(Task).where(Task.site_id == site_id, Task.archived_at.is_(None)).order_by(Task.name)).all()
    score = next((s for s in stats.scores(session, ws, days=days, site_id=site_id)), None)
    task_ids = {t.id for t in tasks}
    schedules = [serial.schedule(sch, scheduler.next_run_time(sch.id))
                 for sch in session.scalars(select(Schedule).where(Schedule.workspace_id == ws)).all()
                 if task_ids & set(sch.task_ids or [])]
    last = session.scalars(select(Run).where(Run.site_id == site_id).order_by(Run.id.desc()).limit(1)).first()
    if score:
        score = {**score, "last_run_at": serial.iso(score["last_run_at"])}
    return serial.site(site, tasks=[serial.task(t) for t in tasks], score=score, schedules=schedules,
                       last_run_id=last.id if last else None)


@router.patch("/sites/{site_id}")
def update_site(site_id: int, body: SitePatch, session=Depends(get_session), ws=Depends(workspace_id)):
    site = get_or_404(session, Site, site_id, ws)
    data = body.model_dump(exclude_unset=True)
    if "base_url" in data and site.kind == "demo":
        raise HTTPException(400, "L'adresse de la boutique démo ne se modifie pas.")
    if "demo_traps" in data and site.kind != "demo":
        raise HTTPException(400, "Les pièges ne concernent que la boutique démo.")
    for key, value in data.items():
        setattr(site, key, _normalize(value) if key == "base_url" else value)
    return serial.site(site)


@router.delete("/sites/{site_id}")
def archive_site(site_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    site = get_or_404(session, Site, site_id, ws)
    site.archived_at = utcnow()
    return {"ok": True}
