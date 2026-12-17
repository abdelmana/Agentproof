"""AI agent crash-test: sends agents to carry out tasks on a site and produces a report.

Usage:
    .venv/Scripts/python run.py                  # full campaign as defined in config.toml
    .venv/Scripts/python run.py --config x.toml  # another configuration file
    .venv/Scripts/python run.py --serve          # only start the demo shop to browse it
    .venv/Scripts/python run.py --no-traps       # same campaign on the "fixed" demo shop
"""
import argparse
import re
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

from crashtest import config, demo_server, engine, report


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40]


def serve_only(cfg):
    server = demo_server.start(cfg)
    print(f"Demo shop: {cfg['demo_url']}/index.html  (Ctrl+C to stop)")
    print("Active traps:", ", ".join(k for k, v in cfg["demo_site"]["traps"].items() if v) or "none")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        server.shutdown()


def campaign(cfg):
    started_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    out_dir = Path(cfg["report"]["output_dir"]) / datetime.now().strftime("%Y%m%d-%H%M%S")
    out_dir.mkdir(parents=True, exist_ok=True)
    run_cfg = cfg["run"]

    server = demo_server.start(cfg) if cfg["demo_site"]["enabled"] else None
    runs = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=run_cfg["headless"], slow_mo=run_cfg["slow_mo_ms"])
            for task in cfg["tasks"]:
                for agent_cfg in cfg["agents"]:
                    for attempt in range(1, run_cfg["runs_per_task"] + 1):
                        name = f"{len(runs) + 1:02d}-{slug(task['name'])}-{slug(agent_cfg['name'])}"
                        print(f"\n▶ {task['name']} · {agent_cfg['name']} · run {attempt}")
                        entry = {"task": task["name"], "agent": agent_cfg["name"], "model_id": agent_cfg["model_id"],
                                 "attempt": attempt, "dir": name}
                        entry.update(engine.execute_run(cfg, browser, task, agent_cfg, out_dir / name))
                        runs.append(entry)
                        j = entry.get("judge")
                        judged = f"  (judge: {j['confiance']}% confidence, " \
                                 f"{sum(p['verifiee'] for p in j['preuves'])}/{len(j['preuves'])} proof(s) verified)" if j else ""
                        print(f"  → {entry['verdict_label']}{judged}")
            browser.close()
    finally:
        if server:
            server.shutdown()

    path, groups = report.write(cfg, runs, out_dir, started_at)
    print("\n=== Summary ===")
    for g in groups:
        print(f"  {g['rate']:3d}%  {g['agent']} · {g['task']}  ({g['ok']}/{g['runs']}, {g['steps']} steps, {g['tokens']} tokens)")
    print(f"\nReport: {path}")


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="AI agent crash-test")
    default_cfg = Path(__file__).with_name("config.toml")
    if not default_cfg.exists():
        default_cfg = Path(__file__).with_name("config.example.toml")
    parser.add_argument("--config", default=str(default_cfg))
    parser.add_argument("--serve", action="store_true", help="only start the demo shop")
    parser.add_argument("--no-traps", "--sans-pieges", dest="no_traps", action="store_true",
                        help="disable every trap (fixed shop)")
    args = parser.parse_args()
    try:
        cfg = config.load(args.config)
    except config.ConfigError as exc:
        sys.exit(f"Invalid configuration: {exc}")
    if args.no_traps:
        cfg["demo_site"]["traps"] = {name: False for name in cfg["demo_site"]["traps"]}
    if args.serve:
        serve_only(cfg)
    else:
        campaign(cfg)


if __name__ == "__main__":
    main()
