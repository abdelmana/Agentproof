"""Shared FastAPI dependencies."""
import functools

from fastapi import HTTPException
from sqlalchemy import select

from . import settings
from .db import session_scope
from .models import Workspace


@functools.cache
def _default_workspace_id():
    with session_scope() as s:
        return s.scalar(select(Workspace.id).where(Workspace.slug == settings.DEFAULT_WORKSPACE))


def workspace_id() -> int:
    """Current workspace. Today the default workspace; later read from the login token."""
    return _default_workspace_id()


def get_or_404(session, model, obj_id, ws):
    obj = session.get(model, obj_id)
    if obj is None or getattr(obj, "workspace_id", ws) != ws:
        raise HTTPException(404, "Not found")
    return obj
