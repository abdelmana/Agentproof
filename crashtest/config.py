"""Loads config.toml, with default values and basic checks."""
import copy
import os
import tomllib
from pathlib import Path

PROVIDER_TYPES = ("bedrock", "anthropic", "openai", "openai_compatible")


def load_env(path):
    """Loads a .env file (API keys) without overriding variables that are already set."""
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
    "aws": {"profile": "", "region": "us-east-1", "read_timeout": 120, "max_attempts": 5},   # legacy format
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
    """Loads the config. The portal passes require_* = False: tasks and agents then live in the database."""
    path = Path(path).resolve()
    if not path.exists():
        raise ConfigError(f"Configuration file not found: {path}")
    load_env(path.parent / ".env")
    with open(path, "rb") as f:
        cfg = _merge(DEFAULTS, tomllib.load(f))

    # Model providers. Legacy format: a lone [aws] section becomes the "bedrock" provider.
    if not cfg["providers"]:
        aws = cfg["aws"]
        cfg["providers"] = {"bedrock": {"type": "bedrock", "aws_profile": aws["profile"], "region": aws["region"],
                                        "read_timeout": aws["read_timeout"], "max_attempts": aws["max_attempts"]}}
    for pid, pcfg in cfg["providers"].items():
        if pcfg.get("type") not in PROVIDER_TYPES:
            raise ConfigError(f"[providers.{pid}]: unknown type \"{pcfg.get('type')}\" ({', '.join(PROVIDER_TYPES)}).")
    cfg["default_provider"] = cfg["default_provider"] or next(iter(cfg["providers"]))
    if cfg["default_provider"] not in cfg["providers"]:
        raise ConfigError(f"default_provider \"{cfg['default_provider']}\" is not declared in [providers].")
    cfg["judge"]["provider"] = cfg["judge"]["provider"] or cfg["default_provider"]
    if cfg["judge"]["provider"] not in cfg["providers"]:
        raise ConfigError(f"[judge] provider \"{cfg['judge']['provider']}\" is not declared in [providers].")

    cfg["raw_agents"] = [{**AGENT_DEFAULTS, "provider": cfg["default_provider"], **a} for a in cfg["agents"]]
    for a in cfg["raw_agents"]:
        if a["provider"] not in cfg["providers"]:
            raise ConfigError(f"Agent \"{a.get('name')}\": provider \"{a['provider']}\" is not declared in [providers].")
    cfg["agents"] = [a for a in cfg["raw_agents"] if a["enabled"]]
    if require_agents and not cfg["agents"]:
        raise ConfigError("No active agent: add an [[agents]] block with enabled = true.")
    for agent in cfg["agents"]:
        for key in ("name", "model_id"):
            if not agent.get(key):
                raise ConfigError(f"Every [[agents]] block must define '{key}'.")

    if require_tasks and not cfg["tasks"]:
        raise ConfigError("No task: add at least one [[tasks]] block.")
    demo = cfg["demo_site"]
    cfg["demo_url"] = f"http://{demo['host']}:{demo['port']}"
    tasks = []
    for task in cfg["tasks"]:
        task = {**TASK_DEFAULTS, **task}
        for key in ("name", "start_url", "instruction"):
            if not task.get(key):
                raise ConfigError(f"Every [[tasks]] block must define '{key}'.")
        if not cfg["judge"]["enabled"] and not task["success_url_contains"] and not task["success_text_contains"]:
            raise ConfigError(f"Task '{task['name']}': enable [judge] or define success_* criteria.")
        task["start_url"] = task["start_url"].replace("{demo_url}", cfg["demo_url"])
        task["instruction"] = task["instruction"].strip()
        tasks.append(task)
    cfg["tasks"] = tasks

    cfg["report"]["output_dir"] = str((path.parent / cfg["report"]["output_dir"]).resolve())
    cfg["portal"]["data_dir"] = str((path.parent / cfg["portal"]["data_dir"]).resolve())
    cfg["base_dir"] = str(path.parent)
    return cfg
