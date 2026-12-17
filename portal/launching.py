"""Création des campagnes : instantanés des tâches/agents, estimation du coût, budget."""
from datetime import datetime, timedelta
from statistics import mean
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

from . import catalog, safety, settings
from .db import utcnow
from .models import Agent, Launch, Run, Site, Task

# Hypothèses quand aucun historique n'existe (tokens par étape et pour le juge).
TOKENS_PER_STEP_VISION = 6000
TOKENS_PER_STEP_TEXT = 2500
OUTPUT_PER_STEP = 200
JUDGE_IN, JUDGE_OUT = 8000, 700
DEFAULT_EXPECTED_STEPS = 12


class LaunchError(Exception):
    def __init__(self, message, code="refus", status=400, extra=None):
        super().__init__(message)
        self.code, self.status, self.extra = code, status, extra or {}


def compose_instruction(task: Task) -> str:
    """Instruction envoyée à l'agent : objectif + données de test + règle de sécurité + point d'arrêt."""
    parts = [task.instruction.strip()]
    if task.test_data:
        parts.append("Données de test :\n" + "\n".join(f"- {k} : {v}" for k, v in task.test_data.items()))
    parts.append(catalog.SAFETY_LEVELS[task.safety_level]["rule"])
    if task.stop_point.strip():
        parts.append(f"Point d'arrêt : {task.stop_point.strip()}")
    return "\n\n".join(parts)


def task_snapshot(task: Task, site: Site) -> dict:
    cfg = settings.cfg()
    start_url = task.start_url.replace("{demo_url}", cfg["demo_url"])
    return {
        "name": task.name,
        "template": task.template,
        "start_url": start_url,
        "instruction": compose_instruction(task),
        "objective": task.instruction,
        "success_url_contains": task.success_url_contains,
        "success_text_contains": list(task.success_text_contains or []),
        "max_steps": task.max_steps,
        "safety_level": task.safety_level,
        "site_kind": site.kind,
        "site_ownership": site.ownership,
        "demo_traps": dict(site.demo_traps or {}),
        "domain": safety.domain_of(start_url),
    }


def agent_snapshot(agent: Agent) -> dict:
    return {"name": agent.name, "provider": agent.provider or settings.cfg()["default_provider"], "model_id": agent.model_id,
            "screenshot": agent.screenshot,
            "max_tokens": agent.max_tokens, "price_input_per_mtok": agent.price_in,
            "price_output_per_mtok": agent.price_out}


def _judge_cost():
    j = settings.cfg()["judge"]
    if not j["enabled"]:
        return 0.0
    return (JUDGE_IN * j["price_input_per_mtok"] + JUDGE_OUT * j["price_output_per_mtok"]) / 1e6


def _step_cost(agent: Agent):
    per_step_in = TOKENS_PER_STEP_VISION if agent.screenshot else TOKENS_PER_STEP_TEXT
    return (per_step_in * agent.price_in + OUTPUT_PER_STEP * agent.price_out) / 1e6


def estimate_pair(session, task: Task, agent: Agent) -> dict:
    """Coût probable et pire cas d'un essai (tâche × agent), d'après l'historique si possible."""
    max_steps = task.max_steps or settings.cfg()["run"]["max_steps"]
    rows = session.execute(
        select(Run.cost_usd, Run.n_steps).where(Run.task_id == task.id, Run.agent_id == agent.id,
                                                 Run.status == "done", Run.cost_usd > 0)
        .order_by(Run.finished_at.desc()).limit(20)).all()
    if rows:
        likely = mean(r.cost_usd for r in rows)
        per_step = mean(r.cost_usd / max(r.n_steps, 1) for r in rows)
        basis = f"moyenne de {len(rows)} essai(s) précédent(s)"
    else:
        per_step = _step_cost(agent)
        likely = per_step * min(DEFAULT_EXPECTED_STEPS, max_steps) + _judge_cost()
        basis = "estimation sans historique"
    worst = per_step * max_steps + _judge_cost()
    return {"likely": round(likely, 4), "worst": round(max(worst, likely), 4), "basis": basis}


def paris_now():
    return datetime.now(ZoneInfo(settings.TIMEZONE))


def _utc_bounds(start_local):
    return start_local.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)


def spend(session, workspace_id) -> dict:
    now = paris_now()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = day_start.replace(day=1)

    def total(since):
        return session.scalar(select(func.coalesce(func.sum(Run.cost_usd), 0.0)).where(
            Run.workspace_id == workspace_id, Run.finished_at >= _utc_bounds(since))) or 0.0

    portal = settings.cfg()["portal"]
    today, month = total(day_start), total(month_start)
    return {"today": round(today, 4), "month": round(month, 4),
            "daily_budget": portal["daily_budget_usd"], "monthly_budget": portal["monthly_budget_usd"],
            "remaining_today": round(max(0.0, portal["daily_budget_usd"] - today), 4),
            "remaining_month": round(max(0.0, portal["monthly_budget_usd"] - month), 4)}


def plan(session, workspace_id, task_ids, agent_ids, runs_per_pair):
    """Vérifie et chiffre une campagne sans la créer."""
    tasks = session.scalars(select(Task).where(Task.workspace_id == workspace_id, Task.id.in_(task_ids),
                                               Task.archived_at.is_(None))).all()
    agents = session.scalars(select(Agent).where(Agent.workspace_id == workspace_id, Agent.id.in_(agent_ids),
                                                 Agent.archived_at.is_(None))).all()
    if not tasks:
        raise LaunchError("Choisissez au moins une tâche.")
    if not agents:
        raise LaunchError("Choisissez au moins un agent.")
    disabled = [a.name for a in agents if not a.enabled]
    if disabled:
        raise LaunchError("Agent(s) désactivé(s) : " + ", ".join(disabled))
    known = settings.cfg()["providers"]
    orphans = [a.name for a in agents if (a.provider or settings.cfg()["default_provider"]) not in known]
    if orphans:
        raise LaunchError("Fournisseur absent de config.toml pour : " + ", ".join(orphans), code="fournisseur")
    runs_per_pair = max(1, min(int(runs_per_pair or 1), 10))
    allowed = settings.cfg()["portal"]["allowed_email_domains"]
    pairs, likely, worst, problems = [], 0.0, 0.0, []
    for task in tasks:
        for p in safety.task_problems(task, task.site, allowed):
            problems.append({**p, "task": task.name})
        for agent in agents:
            est = estimate_pair(session, task, agent)
            pairs.append({"task_id": task.id, "task": task.name, "agent_id": agent.id, "agent": agent.name, **est})
            likely += est["likely"] * runs_per_pair
            worst += est["worst"] * runs_per_pair
    count = len(pairs) * runs_per_pair
    budget = spend(session, workspace_id)
    portal = settings.cfg()["portal"]
    return {
        "runs": count, "runs_per_pair": runs_per_pair, "pairs": pairs,
        "likely_usd": round(likely, 3), "worst_usd": round(worst, 3),
        "needs_confirmation": likely > portal["confirm_above_usd"],
        "over_budget": likely > budget["remaining_today"] or likely > budget["remaining_month"],
        "budget": budget, "problems": problems,
        "tasks": tasks, "agents": agents,
    }


def create_launch(session, workspace_id, task_ids, agent_ids, runs_per_pair=1, trigger="manuel",
                  schedule_id=None, label="", confirm_cost=False):
    p = plan(session, workspace_id, task_ids, agent_ids, runs_per_pair)
    if p["problems"]:
        raise LaunchError(p["problems"][0]["message"], code=p["problems"][0]["code"], status=422,
                          extra={"problems": p["problems"]})
    if p["over_budget"]:
        raise LaunchError(f"Budget insuffisant : coût probable {p['likely_usd']:.2f} $, reste "
                          f"{p['budget']['remaining_today']:.2f} $ aujourd'hui.", code="budget", status=409)
    if trigger == "manuel" and p["needs_confirmation"] and not confirm_cost:
        raise LaunchError(f"Confirmez le coût estimé ({p['likely_usd']:.2f} $).", code="confirmation", status=409,
                          extra={"likely_usd": p["likely_usd"]})
    cfg = settings.cfg()
    launch = Launch(workspace_id=workspace_id, trigger=trigger, schedule_id=schedule_id,
                    label=label or ", ".join(t.name for t in p["tasks"])[:200], status="en_file",
                    estimated_cost=p["likely_usd"],
                    settings_snapshot={"run": cfg["run"], "judge": {k: v for k, v in cfg["judge"].items()},
                                       "report": cfg["report"]})
    session.add(launch)
    session.flush()
    priority = 5 if trigger == "manuel" else 7
    for task in p["tasks"]:
        snap = task_snapshot(task, task.site)
        for agent in p["agents"]:
            for attempt in range(1, p["runs_per_pair"] + 1):
                session.add(Run(workspace_id=workspace_id, launch_id=launch.id, site_id=task.site_id, task_id=task.id,
                                agent_id=agent.id, attempt=attempt, status="queued", priority=priority,
                                task_snapshot=snap, agent_snapshot=agent_snapshot(agent)))
    session.flush()
    return launch


def refresh_launch_status(session, launch_id):
    launch = session.get(Launch, launch_id)
    if launch is None:
        return
    statuses = [s for (s,) in session.execute(select(Run.status).where(Run.launch_id == launch_id)).all()]
    if any(s == "running" for s in statuses):
        launch.status = "en_cours"
    elif any(s == "queued" for s in statuses):
        launch.status = "en_file" if not any(s in ("done", "error", "canceled") for s in statuses) else "en_cours"
    else:
        launch.status = "annulee" if statuses and all(s == "canceled" for s in statuses) else "terminee"
        launch.finished_at = launch.finished_at or utcnow()


def day_window(days):
    return None if not days else utcnow() - timedelta(days=int(days))
