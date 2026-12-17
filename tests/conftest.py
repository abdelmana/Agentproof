"""Tests run against the example configuration and a throw-away data directory."""
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("CRASHTEST_CONFIG", str(ROOT / "config.example.toml"))
os.environ.setdefault("CRASHTEST_DATA_DIR", tempfile.mkdtemp(prefix="crashtest-tests-"))
