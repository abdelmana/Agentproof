"""Processus d'essai : `python -m portal.worker <run_id>`.

Lancé par le superviseur, un essai à la fois. Isolé dans son propre processus : Playwright (API synchrone)
y tourne sans boucle asyncio, et un essai bloqué peut être tué sans toucher au portail.
"""
import json
import sys
import traceback

from playwright.sync_api import sync_playwright

from crashtest import demo_server, engine
from crashtest.audit import RULES

from . import catalog, launching, safety, settings
from .db import session_scope, utcnow
from .models import Issue, Proof, Run, Step


def _cost(entry, agent_snap, judge_cfg):
    usage = entry["usage"]
    judge_usage = (entry.get("judge") or {}).get("usage", {"input": 0, "output": 0})
    return (usage["input"] * agent_snap["price_input_per_mtok"] + usage["output"] * agent_snap["price_output_per_mtok"]
            + judge_usage["input"] * judge_cfg["price_input_per_mtok"]
            + judge_usage["output"] * judge_cfg["price_output_per_mtok"]) / 1e6


def _fail(run_id, message):
    with session_scope() as s:
        run = s.get(Run, run_id)
        run.status, run.error = "error", message
        run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
        run.finished_at = utcnow()
        launching.refresh_launch_status(s, run.launch_id)


def main(run_id: int):
    cfg = settings.cfg()
    with session_scope() as s:
        run = s.get(Run, run_id)
        if run is None or run.status != "running":
            print(f"Essai {run_id} introuvable ou non réservé ; arrêt.")
            return
        task, agent_snap, workspace_id = dict(run.task_snapshot), dict(run.agent_snapshot), run.workspace_id
    media = settings.media_dir(workspace_id, run_id)
    media.mkdir(parents=True, exist_ok=True)
    print(f"▶ Essai {run_id} · {task['name']} · {agent_snap['name']}", flush=True)

    if task["site_kind"] != "demo" and task["safety_level"] != "transactionnel" and not safety.robots_allows(task["start_url"]):
        _fail(run_id, "robots.txt du site interdit l'accès automatisé à cette page : essai non lancé.")
        return

    def on_step(step, usage):
        with session_scope() as s:
            s.add(Step(run_id=run_id, n=step["n"], url=step.get("url", ""), action=step.get("action", ""),
                       params=step.get("params", {}), reason=step.get("raison", ""), result=step.get("resultat", ""),
                       is_error=bool(step.get("erreur")), duration_s=float(step.get("duree") or 0),
                       t_start=float(step.get("t") or 0), screenshot=step.get("capture", "")))
            run = s.get(Run, run_id)
            run.n_steps, run.heartbeat_at = step["n"], utcnow()
            run.in_tokens, run.out_tokens = usage["input"], usage["output"]
            run.cost_usd = round((usage["input"] * agent_snap["price_input_per_mtok"]
                                  + usage["output"] * agent_snap["price_output_per_mtok"]) / 1e6, 5)
        print(f"   étape {step['n']:2d} : {step.get('action')} — {step.get('raison', '')[:90]}", flush=True)

    def should_stop():
        with session_scope() as s:
            return bool(s.get(Run, run_id).cancel_requested)

    server = None
    try:
        if task["site_kind"] == "demo":
            server = demo_server.start(cfg, traps=task.get("demo_traps") or {})
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=cfg["run"]["headless"], slow_mo=cfg["run"]["slow_mo_ms"])
            entry = engine.execute_run(cfg, browser, task, agent_snap, media,
                                       on_step=on_step, should_stop=should_stop,
                                       log=lambda m: print(m, flush=True))
            browser.close()
    except Exception as exc:
        traceback.print_exc()
        _fail(run_id, f"{type(exc).__name__} : {exc}")
        return
    finally:
        if server:
            server.shutdown()

    (media / "pages.json").write_text(json.dumps({"pages": entry.get("pages", []), "final_text": entry.get("final_text", "")},
                                                 ensure_ascii=False), encoding="utf-8")
    _persist(run_id, workspace_id, entry, agent_snap, cfg)
    print(f"  → {entry['verdict_label']}", flush=True)


def _persist(run_id, workspace_id, entry, agent_snap, cfg):
    judge = entry.get("judge") or {}
    with session_scope() as s:
        run = s.get(Run, run_id)
        run.status = "canceled" if entry.get("cancelled") else ("error" if entry.get("error") else "done")
        run.finished_at = utcnow()
        run.verdict_code, run.verdict_label = entry["verdict_code"], entry["verdict_label"]
        run.verdict_by = entry.get("verdict_par", "")
        run.success = bool(entry.get("success")) if entry.get("success") is not None else None
        run.criteria_ok = entry.get("criteres_ok")
        run.disagreement = bool(entry.get("desaccord"))
        run.outcome_fin = entry["outcome"]["fin"]
        run.outcome_motif = entry["outcome"].get("motif", "")
        run.outcome_details = entry["outcome"].get("details", "")
        run.check = entry.get("check") or {}
        run.judge_verdict = judge.get("verdict", "")
        run.judge_confidence = judge.get("confiance")
        run.judge_goal = judge.get("objectif_final", "")
        run.judge_reasoning = judge.get("raisonnement", "")
        run.judge_note = judge.get("note", "")
        run.judge_model_id = judge.get("model_id", "")
        run.in_tokens, run.out_tokens = entry["usage"]["input"], entry["usage"]["output"]
        ju = judge.get("usage", {"input": 0, "output": 0})
        run.judge_in_tokens, run.judge_out_tokens = ju["input"], ju["output"]
        run.cost_usd = round(_cost(entry, agent_snap, cfg["judge"]), 5)
        run.duration_s = entry.get("duration") or 0
        run.n_steps = len(entry.get("steps", []))
        run.final_url = entry.get("final_url", "")
        run.final_capture = entry.get("final_capture", "")
        run.video = entry.get("video", "")
        run.error = entry.get("error", "") or ""
        for i, proof in enumerate(judge.get("preuves", []), start=1):
            s.add(Proof(run_id=run_id, idx=i, source=str(proof.get("source", "")), quote=proof.get("citation", ""),
                        explanation=proof.get("ce_que_ca_prouve", ""), verified=bool(proof.get("verifiee")),
                        found_in=proof.get("trouvee_dans", ""), step_n=proof.get("etape"),
                        capture=proof.get("capture", "")))
        for issue in entry.get("issues", {}).values():
            s.add(Issue(workspace_id=workspace_id, run_id=run_id, site_id=run.site_id, page_path=issue["page"],
                        kind_code=catalog.ISSUE_KINDS.get(issue["probleme"], "autre"), kind_label=issue["probleme"],
                        element=issue["element"], sample=issue.get("exemple", "")[:200],
                        occurrences=issue["occurrences"], severity=issue["gravite"],
                        advice=issue.get("conseil") or RULES.get(issue["probleme"], ("", ""))[1]))
        # Une erreur technique ne compte pas contre le site : on relance une fois automatiquement.
        if run.verdict_code == "erreur_technique" and run.retry_of is None and not entry.get("cancelled"):
            s.add(Run(workspace_id=run.workspace_id, launch_id=run.launch_id, site_id=run.site_id, task_id=run.task_id,
                      agent_id=run.agent_id, attempt=run.attempt, retry_of=run.id, status="queued", priority=4,
                      task_snapshot=run.task_snapshot, agent_snapshot=run.agent_snapshot))
        s.flush()
        launching.refresh_launch_status(s, run.launch_id)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main(int(sys.argv[1]))
