"""Dépendances FastAPI communes."""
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
    """Espace courant. Aujourd'hui l'espace par défaut ; demain lu depuis le jeton de connexion."""
    return _default_workspace_id()


def get_or_404(session, model, obj_id, ws):
    obj = session.get(model, obj_id)
    if obj is None or getattr(obj, "workspace_id", ws) != ws:
        raise HTTPException(404, "Introuvable")
    return obj
