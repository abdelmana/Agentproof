"""Crash-test d'agents IA : envoie des agents réaliser des tâches sur un site et produit un rapport.

Usage :
    .venv/Scripts/python run.py                  # campagne complète selon config.toml
    .venv/Scripts/python run.py --config x.toml  # autre fichier de configuration
    .venv/Scripts/python run.py --serve          # lance seulement le site démo pour le visiter
    .venv/Scripts/python run.py --sans-pieges    # même campagne sur le site démo "corrigé"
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
    print(f"Site démo : {cfg['demo_url']}/index.html  (Ctrl+C pour arrêter)")
    print("Pièges actifs :", ", ".join(k for k, v in cfg["demo_site"]["traps"].items() if v) or "aucun")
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
                        print(f"\n▶ {task['name']} · {agent_cfg['name']} · essai {attempt}")
                        entry = {"task": task["name"], "agent": agent_cfg["name"], "model_id": agent_cfg["model_id"],
                                 "attempt": attempt, "dir": name}
                        entry.update(engine.execute_run(cfg, browser, task, agent_cfg, out_dir / name))
                        runs.append(entry)
                        j = entry.get("judge")
                        judged = f"  (juge : {j['confiance']} % de confiance, " \
                                 f"{sum(p['verifiee'] for p in j['preuves'])}/{len(j['preuves'])} preuve(s) vérifiée(s))" if j else ""
                        print(f"  → {entry['verdict_label']}{judged}")
            browser.close()
    finally:
        if server:
            server.shutdown()

    path, groups = report.write(cfg, runs, out_dir, started_at)
    print("\n=== Synthèse ===")
    for g in groups:
        print(f"  {g['rate']:3d} %  {g['agent']} · {g['task']}  ({g['ok']}/{g['runs']}, {g['steps']} étapes, {g['tokens']} tokens)")
    print(f"\nRapport : {path}")


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Crash-test d'agents IA")
    default_cfg = Path(__file__).with_name("config.toml")
    if not default_cfg.exists():
        default_cfg = Path(__file__).with_name("config.example.toml")
    parser.add_argument("--config", default=str(default_cfg))
    parser.add_argument("--serve", action="store_true", help="lancer seulement le site démo")
    parser.add_argument("--sans-pieges", action="store_true", help="désactiver tous les pièges (site corrigé)")
    args = parser.parse_args()
    try:
        cfg = config.load(args.config)
    except config.ConfigError as exc:
        sys.exit(f"Configuration invalide : {exc}")
    if args.sans_pieges:
        cfg["demo_site"]["traps"] = {name: False for name in cfg["demo_site"]["traps"]}
    if args.serve:
        serve_only(cfg)
    else:
        campaign(cfg)


if __name__ == "__main__":
    main()
