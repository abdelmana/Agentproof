import time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from crashtest import providers

from .. import serial, settings, stats
from ..db import get_session, utcnow
from ..deps import get_or_404, workspace_id
from ..models import Agent

router = APIRouter(tags=["agents"])


class AgentIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    provider: str = Field(min_length=1, max_length=40)
    model_id: str = Field(min_length=3, max_length=200)
    screenshot: bool = True
    max_tokens: int = Field(default=1024, ge=256, le=8192)
    price_in: float = Field(default=0.0, ge=0)
    price_out: float = Field(default=0.0, ge=0)
    enabled: bool = True


class AgentPatch(BaseModel):
    name: str | None = None
    provider: str | None = None
    model_id: str | None = None
    screenshot: bool | None = None
    max_tokens: int | None = Field(default=None, ge=256, le=8192)
    price_in: float | None = Field(default=None, ge=0)
    price_out: float | None = Field(default=None, ge=0)
    enabled: bool | None = None


@router.get("/agents")
def list_agents(days: int = 90, session=Depends(get_session), ws=Depends(workspace_id)):
    agents = session.scalars(select(Agent).where(Agent.workspace_id == ws, Agent.archived_at.is_(None))
                             .order_by(Agent.enabled.desc(), Agent.name)).all()
    by_agent = {g["key"]: g for g in stats.breakdown(session, ws, "agent", days=days)}
    return [serial.agent(a, stats=by_agent.get(a.id)) for a in agents]


def _check_provider(pid):
    if pid not in settings.cfg()["providers"]:
        raise HTTPException(422, f"Fournisseur « {pid} » non déclaré dans config.toml ([providers.{pid}]).")


@router.post("/agents", status_code=201)
def create_agent(body: AgentIn, session=Depends(get_session), ws=Depends(workspace_id)):
    _check_provider(body.provider)
    agent = Agent(workspace_id=ws, source="user", **body.model_dump())
    session.add(agent)
    session.flush()
    return serial.agent(agent)


@router.patch("/agents/{agent_id}")
def update_agent(agent_id: int, body: AgentPatch, session=Depends(get_session), ws=Depends(workspace_id)):
    agent = get_or_404(session, Agent, agent_id, ws)
    data = body.model_dump(exclude_unset=True)
    if "provider" in data:
        _check_provider(data["provider"])
    for key, value in data.items():
        setattr(agent, key, value)
    return serial.agent(agent)


@router.delete("/agents/{agent_id}")
def archive_agent(agent_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    agent = get_or_404(session, Agent, agent_id, ws)
    agent.archived_at, agent.enabled = utcnow(), False
    return {"ok": True}


@router.post("/agents/{agent_id}/test")
def test_agent(agent_id: int, session=Depends(get_session), ws=Depends(workspace_id)):
    agent = get_or_404(session, Agent, agent_id, ws)
    try:
        provider = providers.get(settings.cfg(), agent.provider or settings.cfg()["default_provider"])
        t0 = time.time()
        result = provider.chat(agent.model_id, "Tu réponds en un mot.",
                               [{"role": "user", "content": [{"text": "Réponds seulement : OK"}]}], [], 64)
        return {"ok": True, "reply": result.text, "latency_s": round(time.time() - t0, 2)}
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__} : {str(exc)[:300]}"}


_models_cache: dict[str, tuple[float, list]] = {}


@router.get("/providers")
def list_providers():
    """Fournisseurs déclarés dans config.toml, avec leur état (aucun secret n'est renvoyé)."""
    cfg = settings.cfg()
    out = []
    for pid in cfg["providers"]:
        provider = providers.get(cfg, pid)
        try:
            status = provider.status()
        except Exception as exc:
            status = {"ok": False, "detail": f"{type(exc).__name__} : {exc}"}
        out.append({"id": pid, "type": provider.type, "label": provider.label(), **status,
                    "default": pid == cfg["default_provider"], "judge": pid == cfg["judge"]["provider"]})
    return out


@router.get("/providers/{provider_id}/models")
def provider_models(provider_id: str, refresh: bool = False):
    cfg = settings.cfg()
    if provider_id not in cfg["providers"]:
        raise HTTPException(404, "Fournisseur inconnu")
    cached = _models_cache.get(provider_id)
    if cached and not refresh and time.time() - cached[0] < 3600:
        return cached[1]
    try:
        models = providers.get(cfg, provider_id).list_models()
    except Exception as exc:
        raise HTTPException(502, f"Impossible de lister les modèles : {type(exc).__name__} : {str(exc)[:200]}")
    _models_cache[provider_id] = (time.time(), models)
    return models
