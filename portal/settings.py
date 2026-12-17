"""Réglages globaux du portail : lus une fois depuis config.toml."""
import functools
import os
from pathlib import Path

from crashtest import config

ROOT = Path(__file__).resolve().parent.parent
# config.toml (local, non versionné) ; à défaut, l'exemple livré avec le dépôt.
CONFIG_PATH = Path(os.environ.get("CRASHTEST_CONFIG") or
                   (ROOT / "config.toml" if (ROOT / "config.toml").exists() else ROOT / "config.example.toml"))
WEB_DIST = ROOT / "web" / "dist"
DEFAULT_WORKSPACE = "default"
TIMEZONE = "Europe/Paris"


@functools.cache
def cfg():
    return config.load(CONFIG_PATH, require_tasks=False, require_agents=False)


def data_dir() -> Path:
    path = Path(os.environ.get("CRASHTEST_DATA_DIR") or cfg()["portal"]["data_dir"])
    path.mkdir(parents=True, exist_ok=True)
    return path


def media_dir(workspace_id: int, run_id: int) -> Path:
    return data_dir() / "media" / str(workspace_id) / str(run_id)
