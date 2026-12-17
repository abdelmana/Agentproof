"""Chargement de config.toml, avec valeurs par défaut et vérifications de base."""
import copy
import os
import tomllib
from pathlib import Path

PROVIDER_TYPES = ("bedrock", "anthropic", "openai", "openai_compatible")


def load_env(path):
    """Charge un fichier .env (clés API) sans écraser les variables déjà définies."""
    if not path.exists():
        return
    try:
        from dotenv import load_dotenv
        load_dotenv(path, override=False)
        return
    except ImportError:
        pass
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

DEFAULTS = {
    "aws": {"profile": "", "region": "us-east-1", "read_timeout": 120, "max_attempts": 5},   # ancien format
    "providers": {},
    "default_provider": "",
    "agents": [],
    "run": {
        "max_steps": 25,
        "runs_per_task": 1,
        "action_timeout_ms": 3000,
        "headless": True,
        "slow_mo_ms": 0,
        "viewport_width": 1280,
        "viewport_height": 800,
        "max_page_text": 3000,
    },
    "demo_site": {
        "enabled": True,
        "host": "127.0.0.1",
        "port": 8000,
        "traps": {"cookie_banner": True, "unlabeled_button": True, "custom_date_picker": True, "fake_captcha": True},
    },
    "tasks": [],
    "judge": {
        "enabled": True,
        "provider": "",
        "model_id": "claude-sonnet-5-5",
        "max_tokens": 2000,
        "min_confidence": 70,
        "page_excerpt_chars": 800,
        "price_input_per_mtok": 0.0,
        "price_output_per_mtok": 0.0,
    },
    "portal": {
        "host": "127.0.0.1",
        "port": 8765,
        "data_dir": "data",
        "open_browser": True,
        "daily_budget_usd": 10.0,
        "monthly_budget_usd": 100.0,
        "confirm_above_usd": 2.0,
        "run_timeout_s": 900,
        "domain_min_interval_s": 30,
        "domain_daily_max": 20,
        "allowed_email_domains": ["example.com", "example.org", "example.net", "example.fr"],
    },
    "report": {"output_dir": "rapports", "record_video": True, "screenshot_quality": 60,
               "highlight_actions": True, "end_card_seconds": 3},
}

AGENT_DEFAULTS = {"enabled": True, "screenshot": True, "max_tokens": 1024, "price_input_per_mtok": 0.0, "price_output_per_mtok": 0.0}
TASK_DEFAULTS = {"success_url_contains": "", "success_text_contains": []}


class ConfigError(Exception):
    pass


def _merge(base, override):
    out = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _merge(out[key], value)
        else:
            out[key] = value
    return out


def load(path, require_tasks=True, require_agents=True):
    """Charge la config. Le portail passe require_* = False : tâches et agents vivent alors en base."""
    path = Path(path).resolve()
    if not path.exists():
        raise ConfigError(f"Fichier de configuration introuvable : {path}")
    load_env(path.parent / ".env")
    with open(path, "rb") as f:
        cfg = _merge(DEFAULTS, tomllib.load(f))

    # Fournisseurs de modèles. Ancien format : une section [aws] seule devient le fournisseur « bedrock ».
    if not cfg["providers"]:
        aws = cfg["aws"]
        cfg["providers"] = {"bedrock": {"type": "bedrock", "aws_profile": aws["profile"], "region": aws["region"],
                                        "read_timeout": aws["read_timeout"], "max_attempts": aws["max_attempts"]}}
    for pid, pcfg in cfg["providers"].items():
        if pcfg.get("type") not in PROVIDER_TYPES:
            raise ConfigError(f"[providers.{pid}] : type « {pcfg.get('type')} » inconnu ({', '.join(PROVIDER_TYPES)}).")
    cfg["default_provider"] = cfg["default_provider"] or next(iter(cfg["providers"]))
    if cfg["default_provider"] not in cfg["providers"]:
        raise ConfigError(f"default_provider « {cfg['default_provider']} » n'est pas déclaré dans [providers].")
    cfg["judge"]["provider"] = cfg["judge"]["provider"] or cfg["default_provider"]
    if cfg["judge"]["provider"] not in cfg["providers"]:
        raise ConfigError(f"[judge] provider « {cfg['judge']['provider']} » n'est pas déclaré dans [providers].")

    cfg["raw_agents"] = [{**AGENT_DEFAULTS, "provider": cfg["default_provider"], **a} for a in cfg["agents"]]
    for a in cfg["raw_agents"]:
        if a["provider"] not in cfg["providers"]:
            raise ConfigError(f"Agent « {a.get('name')} » : fournisseur « {a['provider']} » non déclaré dans [providers].")
    cfg["agents"] = [a for a in cfg["raw_agents"] if a["enabled"]]
    if require_agents and not cfg["agents"]:
        raise ConfigError("Aucun agent actif : ajoutez un bloc [[agents]] avec enabled = true.")
    for agent in cfg["agents"]:
        for key in ("name", "model_id"):
            if not agent.get(key):
                raise ConfigError(f"Chaque [[agents]] doit définir '{key}'.")

    if require_tasks and not cfg["tasks"]:
        raise ConfigError("Aucune tâche : ajoutez au moins un bloc [[tasks]].")
    demo = cfg["demo_site"]
    cfg["demo_url"] = f"http://{demo['host']}:{demo['port']}"
    tasks = []
    for task in cfg["tasks"]:
        task = {**TASK_DEFAULTS, **task}
        for key in ("name", "start_url", "instruction"):
            if not task.get(key):
                raise ConfigError(f"Chaque [[tasks]] doit définir '{key}'.")
        if not cfg["judge"]["enabled"] and not task["success_url_contains"] and not task["success_text_contains"]:
            raise ConfigError(f"Tâche '{task['name']}' : activez [judge] ou définissez des critères success_*.")
        task["start_url"] = task["start_url"].replace("{demo_url}", cfg["demo_url"])
        task["instruction"] = task["instruction"].strip()
        tasks.append(task)
    cfg["tasks"] = tasks

    cfg["report"]["output_dir"] = str((path.parent / cfg["report"]["output_dir"]).resolve())
    cfg["portal"]["data_dir"] = str((path.parent / cfg["portal"]["data_dir"]).resolve())
    cfg["base_dir"] = str(path.parent)
    return cfg
