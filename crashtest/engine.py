"""Un essai complet (tâche × agent) : navigation, jugement, pièces surlignées, bandeau final, vidéo.

Partagé par la ligne de commande (run.py) et le portail (portal/worker.py).
"""
from pathlib import Path

from . import agent, browser, judge, providers, report


def judge_run(cfg, task, entry, run_dir, page=None, log=print):
    """Fixe le verdict final : le juge IA s'il est actif, sinon les critères fixes de la tâche.

    Si la page est encore ouverte, chaque preuve trouvée sur la page finale est capturée surlignée.
    """
    criteria_ok = entry["success"]
    entry["criteres_ok"] = criteria_ok
    if cfg["judge"]["enabled"] and not entry.get("error"):
        shot = run_dir / entry["final_capture"]
        try:
            judge_provider = providers.get(cfg, cfg["judge"]["provider"])
            entry["judge"] = judge.evaluate(judge_provider, cfg["judge"], task, entry, shot.read_bytes() if shot.exists() else None)
        except Exception as exc:
            log(f"    ✖ juge indisponible : {type(exc).__name__} : {str(exc)[:150]}")
    if entry.get("judge"):
        entry["success"] = entry["judge"]["verdict"] == "reussi"
        entry["verdict_par"] = "juge"
        entry["desaccord"] = criteria_ok is not None and criteria_ok != entry["success"]
        if page is not None:
            for i, proof in enumerate(entry["judge"]["preuves"], start=1):
                if proof["verifiee"] and proof["trouvee_dans"] == "FINALE":
                    name = f"piece-{i}.jpg"
                    if browser.capture_proof(page, proof["citation"], run_dir / name, cfg["report"]["screenshot_quality"]):
                        proof["capture"] = name
    else:
        entry["success"] = bool(criteria_ok)
        entry["verdict_par"] = "criteres"
        entry["desaccord"] = False


def execute_run(cfg, pw_browser, task, agent_cfg, run_dir, *, on_step=None, should_stop=None, log=print):
    """Exécute un essai dans un contexte de navigateur neuf. Renvoie le résultat complet (dict)."""
    run_cfg, report_cfg = cfg["run"], cfg["report"]
    run_dir = Path(run_dir)
    run_dir.mkdir(parents=True, exist_ok=True)
    viewport = {"width": run_cfg["viewport_width"], "height": run_cfg["viewport_height"]}
    video_opts = {"record_video_dir": str(run_dir), "record_video_size": viewport} if report_cfg["record_video"] else {}
    context = pw_browser.new_context(viewport=viewport, locale="fr-FR", **video_opts)
    page = context.new_page()

    entry = {}
    try:
        provider = providers.get(cfg, agent_cfg.get("provider") or cfg["default_provider"])
        entry.update(agent.run_task(provider, agent_cfg, run_cfg, report_cfg, page, task, run_dir,
                                    log=log, on_step=on_step, should_stop=should_stop))
    except agent.Cancelled:
        entry.update(_empty(page), cancelled=True, error="Essai annulé à la demande de l'utilisateur.")
        log("    ■ essai annulé")
    except Exception as exc:
        entry.update(_empty(page), error=f"{type(exc).__name__} : {exc}")
        log(f"    ✖ erreur : {entry['error'][:200]}")

    if not entry.get("cancelled"):
        judge_run(cfg, task, entry, run_dir, page=page, log=log)
    else:
        entry.update(criteres_ok=None, verdict_par="criteres", desaccord=False)

    if report_cfg["record_video"]:
        cls, label = report.verdict(entry)
        details = entry.get("error") or (entry.get("judge") or {}).get("raisonnement") or entry["outcome"]["details"]
        browser.show_end_card(page, label, details, cls == "ok", report_cfg["end_card_seconds"])
    video = page.video
    context.close()
    if video:
        target = run_dir / "video.webm"
        Path(video.path()).replace(target)
        entry["video"] = target.name
    entry["verdict_code"] = report.verdict_code(entry)
    entry["verdict_label"] = report.verdict(entry)[1]
    return entry


def _empty(page):
    return dict(steps=[], issues={}, pages=[], final_text="", usage={"input": 0, "output": 0},
                outcome={"fin": "erreur", "motif": "", "details": ""}, success=None, check={},
                final_url=page.url, final_capture="", duration=0)
