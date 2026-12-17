"""Run queue: one run process at a time, budget, per-domain pacing, timeout, cancellation."""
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
    """On start-up: runs still "running" were interrupted when the portal stopped."""
    with session_scope() as s:
        for run in s.scalars(select(Run).where(Run.status == "running")).all():
            if run.worker_pid and psutil.pid_exists(run.worker_pid):
                _kill_tree(run.worker_pid)
            run.status, run.finished_at = "error", utcnow()
            run.error = "Interrupted: the portal was stopped during the run."
            run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
            launching.refresh_launch_status(s, run.launch_id)


class Supervisor(threading.Thread):
    def __init__(self):
        super().__init__(name="supervisor", daemon=True)
        self.stop_event = threading.Event()
        self.proc = None
        self.run_id = None
        self.log_file = None
        self.paused = False
        self.pause_reason = ""

    # --- loop ---------------------------------------------------------------
    def run(self):
        while not self.stop_event.is_set():
            try:
                self.tick()
            except Exception:
                log.exception("Supervisor error")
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

    # --- claiming ----------------------------------------------------------
    def budget_block(self, session, workspace_id):
        budget = launching.spend(session, workspace_id)
        if budget["remaining_today"] <= 0:
            return f"Daily budget reached (${budget['today']:.2f} / ${budget['daily_budget']:.2f})."
        if budget["remaining_month"] <= 0:
            return f"Monthly budget reached (${budget['month']:.2f} / ${budget['monthly_budget']:.2f})."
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
                        run.error = (f"Limit of {portal['domain_daily_max']} runs per 24 h reached for {domain} "
                                     "(third-party site protection).")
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
        log.info("Run %s started (pid %s)", run_id, self.proc.pid)

    # --- monitoring ---------------------------------------------------------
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
                        run.verdict_label, run.error = catalog.VERDICTS["annule"], "Run cancelled (forced stop)."
                    else:
                        run.status, run.verdict_code = "error", "erreur_technique"
                        run.verdict_label = catalog.VERDICTS["erreur_technique"]
                        run.error = f"Timeout: the run lasted more than {timeout} s."
                    launching.refresh_launch_status(s, run.launch_id)
            self._clear()

    def _finished(self, code):
        with session_scope() as s:
            run = s.get(Run, self.run_id)
            if run is not None and run.status == "running":
                run.status, run.finished_at = "error", utcnow()
                run.verdict_code, run.verdict_label = "erreur_technique", catalog.VERDICTS["erreur_technique"]
                run.error = f"The run process stopped unexpectedly (code {code}). See worker.log."
                launching.refresh_launch_status(s, run.launch_id)
        log.info("Run %s finished (code %s)", self.run_id, code)
        self._clear()

    def _clear(self):
        if self.log_file:
            self.log_file.close()
        self.proc, self.run_id, self.log_file = None, None, None

    # --- state --------------------------------------------------------------
    def state(self):
        return {"paused": self.paused, "pause_reason": self.pause_reason if not self.paused else "Paused manually",
                "running_run_id": self.run_id}


supervisor = Supervisor()


def default_workspace_id():
    with session_scope() as s:
        return s.scalar(select(Workspace.id).where(Workspace.slug == settings.DEFAULT_WORKSPACE))
