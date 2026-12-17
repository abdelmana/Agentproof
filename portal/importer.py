"""Import des campagnes lancées en ligne de commande (rapports/*/resultats.json)."""
import json
import shutil
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

from sqlalchemy import select

from crashtest import report as report_mod
from crashtest.audit import RULES

from . import catalog, safety, settings
from .models import Agent, Issue, Launch, Proof, Run, Site, Step, Task

LEGACY_NOTE = "(Instruction non conservée par l'ancien format de rapport.)"


def _site_for(s, ws, url):
    host = safety.domain_of(url) or "inconnu"
    name = f"Import · {host}"
    site = s.scalar(select(Site).where(Site.workspace_id == ws, Site.name == name))
    if site is None:
        kind = "demo" if host in ("127.0.0.1", "localhost") else "web"
        site = Site(workspace_id=ws, name=name, base_url=f"{url.split('/')[0]}//{url.split('/')[2]}" if "//" in url else url,
                    kind=kind, ownership="proprietaire" if kind == "demo" else "tiers",
                    notes="Créé automatiquement par l'import d'anciens rapports.")
        s.add(site)
        s.flush()
    return site


def _task_for(s, ws, site, name, start_url):
    task = s.scalar(select(Task).where(Task.site_id == site.id, Task.name == name))
    if task is None:
        task = Task(workspace_id=ws, site_id=site.id, name=name, template="libre", start_url=start_url,
                    instruction=LEGACY_NOTE, safety_level="lecture_seule")
        s.add(task)
        s.flush()
    return task


def _agent_for(s, ws, name, model_id):
    agent = s.scalar(select(Agent).where(Agent.workspace_id == ws, Agent.name == name))
    if agent is None:
        agent = Agent(workspace_id=ws, name=name, model_id=model_id or "", enabled=False, source="user")
        s.add(agent)
        s.flush()
    return agent


def import_reports(s, ws, reports_dir=None):
    reports_dir = Path(reports_dir or settings.cfg()["report"]["output_dir"])
    done = {(l.settings_snapshot or {}).get("source_dir") for l in s.scalars(
        select(Launch).where(Launch.workspace_id == ws, Launch.trigger == "import")).all()}
    judge_prices = settings.cfg()["judge"]
    imported = {"campaigns": 0, "runs": 0}
    for folder in sorted(p for p in reports_dir.glob("*") if (p / "resultats.json").exists()):
        if folder.name in done:
            continue
        data = json.loads((folder / "resultats.json").read_text(encoding="utf-8"))
        essais = data.get("essais", [])
        if not essais:
            continue
        try:
            local = datetime.strptime(folder.name, "%Y%m%d-%H%M%S").replace(tzinfo=ZoneInfo(settings.TIMEZONE))
        except ValueError:
            local = datetime.fromtimestamp(folder.stat().st_mtime, tz=ZoneInfo(settings.TIMEZONE))
        created = local.astimezone(timezone.utc).replace(tzinfo=None)  # stockage en UTC
        launch = Launch(workspace_id=ws, trigger="import", label=f"Import du {local:%d/%m/%Y %H:%M}",
                        status="terminee", created_at=created, finished_at=created,
                        settings_snapshot={"source_dir": folder.name})
        s.add(launch)
        s.flush()
        for e in essais:
            steps = e.get("steps", [])
            start_url = steps[0]["url"] if steps else e.get("final_url", "")
            site = _site_for(s, ws, start_url)
            task = _task_for(s, ws, site, e.get("task", "Tâche importée"), start_url)
            agent = _agent_for(s, ws, e.get("agent", "Agent importé"), e.get("model_id", ""))
            judge = e.get("judge") or {}
            usage = e.get("usage", {"input": 0, "output": 0})
            ju = judge.get("usage", {"input": 0, "output": 0})
            cost = (usage["input"] * agent.price_in + usage["output"] * agent.price_out
                    + ju["input"] * judge_prices["price_input_per_mtok"] + ju["output"] * judge_prices["price_output_per_mtok"]) / 1e6
            e.setdefault("outcome", {"fin": "", "motif": "", "details": ""})
            code = report_mod.verdict_code(e)
            run = Run(workspace_id=ws, launch_id=launch.id, site_id=site.id, task_id=task.id, agent_id=agent.id,
                      attempt=e.get("attempt", 1), status="error" if e.get("error") else "done",
                      queued_at=created, started_at=created, finished_at=created,
                      verdict_code=code, verdict_label=catalog.VERDICTS.get(code, code),
                      verdict_by=e.get("verdict_par", "criteres"), success=e.get("success"),
                      criteria_ok=e.get("criteres_ok"), disagreement=bool(e.get("desaccord")),
                      outcome_fin=e["outcome"].get("fin", ""), outcome_motif=e["outcome"].get("motif", ""),
                      outcome_details=e["outcome"].get("details", ""), check=e.get("check") or {},
                      judge_verdict=judge.get("verdict", ""), judge_confidence=judge.get("confiance"),
                      judge_goal=judge.get("objectif_final", ""), judge_reasoning=judge.get("raisonnement", ""),
                      judge_note=judge.get("note", ""), judge_model_id=judge.get("model_id", ""),
                      in_tokens=usage["input"], out_tokens=usage["output"],
                      judge_in_tokens=ju["input"], judge_out_tokens=ju["output"], cost_usd=round(cost, 5),
                      duration_s=e.get("duration", 0), n_steps=len(steps), final_url=e.get("final_url", ""),
                      final_capture=e.get("final_capture", ""), video=e.get("video", ""), error=e.get("error", "") or "",
                      task_snapshot={"name": task.name, "start_url": start_url, "instruction": LEGACY_NOTE,
                                     "objective": LEGACY_NOTE, "site_kind": site.kind, "domain": safety.domain_of(start_url)},
                      agent_snapshot={"name": agent.name, "model_id": agent.model_id})
            s.add(run)
            s.flush()
            for st in steps:
                s.add(Step(run_id=run.id, n=st["n"], url=st.get("url", ""), action=st.get("action", ""),
                           params=st.get("params", {}), reason=st.get("raison", ""), result=st.get("resultat", ""),
                           is_error=bool(st.get("erreur")), duration_s=float(st.get("duree") or 0),
                           t_start=float(st.get("t") or 0), screenshot=st.get("capture", "")))
            for i, p in enumerate(judge.get("preuves", []), start=1):
                s.add(Proof(run_id=run.id, idx=i, source=str(p.get("source", "")), quote=p.get("citation", ""),
                            explanation=p.get("ce_que_ca_prouve", ""), verified=bool(p.get("verifiee")),
                            found_in=p.get("trouvee_dans", ""), step_n=p.get("etape"), capture=p.get("capture", "")))
            for issue in e.get("issues", []):
                s.add(Issue(workspace_id=ws, run_id=run.id, site_id=site.id, page_path=issue.get("page", ""),
                            kind_code=catalog.ISSUE_KINDS.get(issue.get("probleme", ""), "autre"),
                            kind_label=issue.get("probleme", ""), element=issue.get("element", ""),
                            sample=(issue.get("exemple") or "")[:200], occurrences=issue.get("occurrences", 1),
                            severity=issue.get("gravite", "moyen"),
                            advice=issue.get("conseil") or RULES.get(issue.get("probleme", ""), ("", ""))[1]))
            source = folder / e.get("dir", "")
            if e.get("dir") and source.is_dir():
                target = settings.media_dir(ws, run.id)
                target.mkdir(parents=True, exist_ok=True)
                for f in source.iterdir():
                    if f.is_file():
                        shutil.copy2(f, target / f.name)
            imported["runs"] += 1
        imported["campaigns"] += 1
    return imported
