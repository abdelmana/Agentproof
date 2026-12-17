from fastapi import APIRouter, Depends, HTTPException

from .. import serial, stats
from ..db import get_session
from ..deps import workspace_id

router = APIRouter(prefix="/stats", tags=["analyses"])


def filters(days: int = 30, site_id: int | None = None, agent_id: int | None = None, task_id: int | None = None,
            exclude_demo: bool = False, trigger: str | None = None):
    return {"days": days, "site_id": site_id, "agent_id": agent_id, "task_id": task_id,
            "exclude_demo": exclude_demo, "trigger": trigger}


@router.get("/overview")
def overview(f=Depends(filters), session=Depends(get_session), ws=Depends(workspace_id)):
    return stats.overview(session, ws, **f)


@router.get("/breakdown")
def breakdown(dimension: str = "agent", f=Depends(filters), session=Depends(get_session), ws=Depends(workspace_id)):
    if dimension not in stats.DIMENSIONS:
        raise HTTPException(422, "Dimension inconnue")
    return stats.breakdown(session, ws, dimension, **f)


@router.get("/timeseries")
def timeseries(bucket: str = "day", group_by: str | None = None, f=Depends(filters), session=Depends(get_session),
               ws=Depends(workspace_id)):
    if group_by and group_by not in stats.DIMENSIONS:
        raise HTTPException(422, "Regroupement inconnu")
    return stats.timeseries(session, ws, bucket, group_by, **f)


@router.get("/matrix")
def matrix(rows: str = "task", cols: str = "agent", f=Depends(filters), session=Depends(get_session),
           ws=Depends(workspace_id)):
    return stats.matrix(session, ws, rows, cols, **f)


@router.get("/issues")
def issues(f=Depends(filters), session=Depends(get_session), ws=Depends(workspace_id)):
    return stats.issues(session, ws, **f)


@router.get("/scores")
def scores(f=Depends(filters), session=Depends(get_session), ws=Depends(workspace_id)):
    return [{**s, "last_run_at": serial.iso(s["last_run_at"])} for s in stats.scores(session, ws, **f)]


@router.get("/costs")
def costs(f=Depends(filters), session=Depends(get_session), ws=Depends(workspace_id)):
    return stats.costs(session, ws, **f)
