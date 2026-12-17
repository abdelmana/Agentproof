from fastapi import APIRouter, Depends

from .. import catalog, importer, settings
from ..db import get_session
from ..deps import workspace_id

router = APIRouter(tags=["système"])


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/catalog")
def get_catalog():
    """Vocabulaire partagé avec l'interface : verdicts, niveaux de sécurité, modèles de tâche, préréglages cron."""
    return {
        "verdicts": catalog.VERDICTS,
        "valid_verdicts": sorted(catalog.VALID_VERDICTS),
        "safety_levels": {k: v["label"] for k, v in catalog.SAFETY_LEVELS.items()},
        "safety_rules": {k: v["rule"] for k, v in catalog.SAFETY_LEVELS.items()},
        "templates": catalog.TEMPLATES,
        "cron_presets": catalog.CRON_PRESETS,
        "issue_kinds": {v: k for k, v in catalog.ISSUE_KINDS.items()},
        "timezone": settings.TIMEZONE,
    }


@router.get("/settings")
def get_settings():
    """Réglages globaux en lecture seule (modifiables dans config.toml)."""
    cfg = settings.cfg()
    return {
        "config_path": str(settings.CONFIG_PATH),
        "providers": {pid: {"type": p["type"], **{k: v for k, v in p.items() if k in ("aws_profile", "region", "base_url", "api_key_env")}}
                      for pid, p in cfg["providers"].items()},
        "default_provider": cfg["default_provider"],
        "judge": {k: cfg["judge"][k] for k in ("enabled", "provider", "model_id", "min_confidence", "price_input_per_mtok",
                                                "price_output_per_mtok")},
        "run": cfg["run"],
        "report": {k: cfg["report"][k] for k in ("record_video", "screenshot_quality", "highlight_actions",
                                                  "end_card_seconds")},
        "portal": {k: v for k, v in cfg["portal"].items() if k != "data_dir"},
        "data_dir": cfg["portal"]["data_dir"],
        "demo_url": cfg["demo_url"],
    }


@router.post("/import")
def import_reports(session=Depends(get_session), ws=Depends(workspace_id)):
    return importer.import_reports(session, ws)
