"""File d'essais : un processus d'essai à la fois, budget, cadence par domaine, délai max, annulation."""
import logging
import os
import subprocess
import sys
import threading
import time
from datetime import timedelta

import psutil
from sqlalchemy import func, select

from . import catalog, launching, settings
from .db import session_scope, utcnow
from .models import Run, Workspace

log = logging.getLogger("portail.file")
CANCEL_GRACE_S = 20


def _kill_tree(pid):
    try:
        parent = psutil.Process(pid)
    except psutil.NoSuchProcess:
        return
    for child in parent.children(recursive=True):
        child.kill()
    parent.kill()


def recover():
    """Au démarrage : les essais restés « en cours » ont été interrompus par l'arrêt du portail."""
    with session_scope() as s:
        for run in s.scalars(select(Run).where(Run.status == "running")).all():
            if run.worker_pid and psutil.pid_exists(run.worker_pid):
                _kill_tree(run.worker_pid)
            run.status, run.finished_at = "error", utcnow()
            run.error = "Interrompu : le portail a été arrêté pendant l'essai."
            run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
            launching.refresh_launch_status(s, run.launch_id)


class Supervisor(threading.Thread):
    def __init__(self):
        super().__init__(name="superviseur", daemon=True)
        self.stop_event = threading.Event()
        self.proc = None
        self.run_id = None
        self.log_file = None
        self.paused = False
        self.pause_reason = ""

    # --- boucle -------------------------------------------------------------
    def run(self):
        while not self.stop_event.is_set():
            try:
                self.tick()
            except Exception:
                log.exception("Erreur du superviseur")
            self.stop_event.wait(1.0)

    def stop(self):
        self.stop_event.set()
        if self.proc and self.proc.poll() is None:
            _kill_tree(self.proc.pid)

    def tick(self):
        if self.proc is not None:
            code = self.proc.poll()
            if code is None:
                self._watch_running()
            else:
                self._finished(code)
            return
        if self.paused:
            return
        run_id = self._claim()
        if run_id is not None:
            self._spawn(run_id)

    # --- réservation --------------------------------------------------------
    def budget_block(self, session, workspace_id):
        budget = launching.spend(session, workspace_id)
        if budget["remaining_today"] <= 0:
            return f"Budget du jour atteint ({budget['today']:.2f} $ / {budget['daily_budget']:.2f} $)."
        if budget["remaining_month"] <= 0:
            return f"Budget du mois atteint ({budget['month']:.2f} $ / {budget['monthly_budget']:.2f} $)."
        return ""

    def _claim(self):
        portal = settings.cfg()["portal"]
        with session_scope() as s:
            queued = s.scalars(select(Run).where(Run.status == "queued")
                               .order_by(Run.priority, Run.queued_at, Run.id)).all()
            if not queued:
                return None
            for run in queued:
                block = self.budget_block(s, run.workspace_id)
                if block:
                    self.pause_reason = block
                    return None
                snap = run.task_snapshot or {}
                if snap.get("site_kind") != "demo" and snap.get("site_ownership") != "proprietaire":
                    domain = snap.get("domain", "")
                    recent = s.scalar(select(func.max(Run.finished_at)).where(
                        Run.id != run.id, Run.task_snapshot["domain"].as_string() == domain))
                    if recent and utcnow() - recent < timedelta(seconds=portal["domain_min_interval_s"]):
                        continue
                    today = s.scalar(select(func.count(Run.id)).where(
                        Run.task_snapshot["domain"].as_string() == domain, Run.status.in_(["done", "error"]),
                        Run.finished_at >= utcnow() - timedelta(hours=24)))
                    if today >= portal["domain_daily_max"]:
                        run.status, run.finished_at = "error", utcnow()
                        run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
                        run.error = (f"Limite de {portal['domain_daily_max']} essais par 24 h atteinte pour {domain} "
                                     "(protection des sites tiers).")
                        launching.refresh_launch_status(s, run.launch_id)
                        continue
                self.pause_reason = ""
                run.status, run.started_at, run.heartbeat_at = "running", utcnow(), utcnow()
                launching.refresh_launch_status(s, run.launch_id)
                return run.id
        return None

    def _spawn(self, run_id):
        with session_scope() as s:
            run = s.get(Run, run_id)
            media = settings.media_dir(run.workspace_id, run_id)
        media.mkdir(parents=True, exist_ok=True)
        self.log_file = open(media / "worker.log", "w", encoding="utf-8")
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "CRASHTEST_CONFIG": str(settings.CONFIG_PATH)}
        self.proc = subprocess.Popen([sys.executable, "-m", "portal.worker", str(run_id)], cwd=str(settings.ROOT),
                                     stdout=self.log_file, stderr=subprocess.STDOUT, creationflags=flags, env=env)
        self.run_id = run_id
        with session_scope() as s:
            s.get(Run, run_id).worker_pid = self.proc.pid
        log.info("Essai %s démarré (pid %s)", run_id, self.proc.pid)

    # --- surveillance -------------------------------------------------------
    def _watch_running(self):
        timeout = settings.cfg()["portal"]["run_timeout_s"]
        with session_scope() as s:
            run = s.get(Run, self.run_id)
            if run is None:
                return
            elapsed = (utcnow() - (run.started_at or utcnow())).total_seconds()
            reason = ""
            if run.cancel_requested and run.cancel_requested_at and \
                    (utcnow() - run.cancel_requested_at).total_seconds() > CANCEL_GRACE_S:
                reason = "annule"
            elif elapsed > timeout:
                reason = "delai"
        if reason:
            _kill_tree(self.proc.pid)
            self.proc.wait(timeout=10)
            with session_scope() as s:
                run = s.get(Run, self.run_id)
                if run.status == "running":
                    run.finished_at = utcnow()
                    if reason == "annule":
                        run.status, run.verdict_code = "canceled", "annule"
                        run.verdict_label, run.error = catalog.VERDICTS["annule"], "Essai annulé (arrêt forcé)."
                    else:
                        run.status, run.verdict_code = "error", "erreur_technique"
                        run.verdict_label = catalog.VERDICTS["erreur_technique"]
                        run.error = f"Délai dépassé : l'essai a duré plus de {timeout} s."
                    launching.refresh_launch_status(s, run.launch_id)
            self._clear()

    def _finished(self, code):
        with session_scope() as s:
            run = s.get(Run, self.run_id)
            if run is not None and run.status == "running":
                run.status, run.finished_at = "error", utcnow()
                run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
                run.error = f"Le processus d'essai s'est arrêté de façon inattendue (code {code}). Voir worker.log."
                launching.refresh_launch_status(s, run.launch_id)
        log.info("Essai %s terminé (code %s)", self.run_id, code)
        self._clear()

    def _clear(self):
        if self.log_file:
            self.log_file.close()
        self.proc, self.run_id, self.log_file = None, None, None

    # --- état ---------------------------------------------------------------
    def state(self):
        return {"paused": self.paused, "pause_reason": self.pause_reason if not self.paused else "Mise en pause manuelle",
                "running_run_id": self.run_id}


supervisor = Supervisor()


def default_workspace_id():
    with session_scope() as s:
        return s.scalar(select(Workspace.id).where(Workspace.slug == settings.DEFAULT_WORKSPACE))
