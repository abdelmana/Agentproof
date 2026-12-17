"""Planifications cron (APScheduler). La base est la source de vérité ; les tâches APScheduler en découlent."""
import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from cron_descriptor import ExpressionDescriptor, Options
from sqlalchemy import select

from . import launching, settings
from .db import session_scope, utcnow
from .models import Launch, Run, Schedule

log = logging.getLogger("portail.planif")
scheduler = BackgroundScheduler(timezone=ZoneInfo(settings.TIMEZONE),
                                job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 300})


class CronError(ValueError):
    pass


def trigger_for(cron, tz=settings.TIMEZONE):
    try:
        return CronTrigger.from_crontab(cron.strip(), timezone=ZoneInfo(tz))
    except (ValueError, KeyError) as exc:
        raise CronError(f"Expression cron invalide : {exc}") from exc


def describe(cron):
    options = Options()
    options.locale_code = "fr_FR"
    options.use_24hour_time_format = True
    try:
        text = ExpressionDescriptor(cron.strip(), options).get_description()
    except Exception:
        return ""
    return text[:1].upper() + text[1:]


def next_fires(cron, tz=settings.TIMEZONE, n=5):
    trig = trigger_for(cron, tz)
    out, prev = [], None
    now = datetime.now(ZoneInfo(tz))
    for _ in range(n):
        nxt = trig.get_next_fire_time(prev, prev + timedelta(seconds=1) if prev else now)
        if nxt is None:
            break
        out.append(nxt)
        prev = nxt
    return out


def fires_per_month(cron, tz=settings.TIMEZONE):
    trig = trigger_for(cron, tz)
    now = datetime.now(ZoneInfo(tz))
    end, count, prev = now + timedelta(days=30), 0, None
    while count < 2000:
        nxt = trig.get_next_fire_time(prev, prev + timedelta(seconds=1) if prev else now)
        if nxt is None or nxt > end:
            break
        count, prev = count + 1, nxt
    return count


def _job_id(schedule_id):
    return f"planif-{schedule_id}"


def upsert(schedule: Schedule):
    job_id = _job_id(schedule.id)
    if scheduler.get_job(job_id):
        scheduler.remove_job(job_id)
    if schedule.enabled and not schedule.paused_reason:
        scheduler.add_job(fire, trigger_for(schedule.cron, schedule.timezone), id=job_id, args=[schedule.id],
                          replace_existing=True)


def remove(schedule_id):
    if scheduler.get_job(_job_id(schedule_id)):
        scheduler.remove_job(_job_id(schedule_id))


def next_run_time(schedule_id):
    job = scheduler.get_job(_job_id(schedule_id))
    return job.next_run_time if job else None


def sync_all():
    with session_scope() as s:
        for schedule in s.scalars(select(Schedule)).all():
            try:
                upsert(schedule)
            except CronError as exc:
                schedule.last_fire_status = str(exc)


def start():
    scheduler.start()
    sync_all()


def _auto_pause_reason(s, schedule):
    """Pause automatique : 3 erreurs techniques de suite, ou 3 CAPTCHA de suite sur un site tiers."""
    last = s.scalars(select(Run).join(Launch, Run.launch_id == Launch.id)
                     .where(Launch.schedule_id == schedule.id, Run.status.in_(["done", "error"]))
                     .order_by(Run.finished_at.desc()).limit(3)).all()
    if len(last) < 3:
        return ""
    if all(r.verdict_code == "erreur_technique" for r in last):
        return "3 erreurs techniques de suite : vérifiez le site ou l'accès au modèle."
    if all(r.verdict_code == "bloque_captcha" and (r.task_snapshot or {}).get("site_ownership") != "proprietaire"
           for r in last):
        return "3 blocages CAPTCHA de suite sur un site tiers : le site se protège, planification suspendue."
    return ""


def fire(schedule_id, manual=False):
    with session_scope() as s:
        schedule = s.get(Schedule, schedule_id)
        if schedule is None:
            return None
        schedule.last_fired_at = utcnow()
        reason = _auto_pause_reason(s, schedule)
        if reason and not manual:
            schedule.paused_reason, schedule.paused_at = reason, utcnow()
            schedule.last_fire_status = "Mise en pause automatique"
            remove(schedule.id)
            return None
        active = s.scalar(select(Launch.id).where(Launch.schedule_id == schedule.id,
                                                  Launch.status.in_(["en_file", "en_cours"])))
        if active:
            schedule.last_fire_status = "Ignoré : la campagne précédente n'est pas terminée."
            return None
        try:
            launch = launching.create_launch(s, schedule.workspace_id, schedule.task_ids, schedule.agent_ids,
                                             schedule.runs_per_pair, trigger="planifie", schedule_id=schedule.id,
                                             label=schedule.name, confirm_cost=True)
        except launching.LaunchError as exc:
            schedule.last_fire_status = f"Non lancé : {exc}"
            log.warning("Planification %s non lancée : %s", schedule_id, exc)
            return None
        schedule.last_fire_status = f"Campagne n° {launch.id} lancée"
        return launch.id
