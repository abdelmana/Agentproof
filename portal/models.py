"""Modèle de données. Chaque table métier porte workspace_id : un espace = un futur client."""
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, utcnow


class Workspace(Base):
    __tablename__ = "workspaces"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Site(Base):
    __tablename__ = "sites"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    base_url: Mapped[str] = mapped_column(String(500))
    kind: Mapped[str] = mapped_column(String(10), default="web")             # web | demo
    ownership: Mapped[str] = mapped_column(String(20), default="tiers")     # tiers | proprietaire
    demo_traps: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    template: Mapped[str] = mapped_column(String(40), default="libre")
    start_url: Mapped[str] = mapped_column(String(500))
    instruction: Mapped[str] = mapped_column(Text)
    test_data: Mapped[dict] = mapped_column(JSON, default=dict)
    success_url_contains: Mapped[str] = mapped_column(String(300), default="")
    success_text_contains: Mapped[list] = mapped_column(JSON, default=list)
    safety_level: Mapped[str] = mapped_column(String(20), default="lecture_seule")  # lecture_seule | jusqu_au_seuil | transactionnel
    stop_point: Mapped[str] = mapped_column(String(300), default="")
    importance: Mapped[int] = mapped_column(Integer, default=1)             # 1 normale, 2 critique
    max_steps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    runs_per_agent: Mapped[int] = mapped_column(Integer, default=1)
    agent_ids: Mapped[list] = mapped_column(JSON, default=list)
    consent_by: Mapped[str] = mapped_column(String(160), default="")
    consent_date: Mapped[str] = mapped_column(String(20), default="")
    consent_expires: Mapped[str] = mapped_column(String(20), default="")
    own_email_ack: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    site: Mapped[Site] = relationship()


class Agent(Base):
    __tablename__ = "agents"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    provider: Mapped[str] = mapped_column(String(40), default="")       # id d'un [providers.<id>] de config.toml
    model_id: Mapped[str] = mapped_column(String(200))
    screenshot: Mapped[bool] = mapped_column(Boolean, default=True)
    max_tokens: Mapped[int] = mapped_column(Integer, default=1024)
    price_in: Mapped[float] = mapped_column(Float, default=0.0)
    price_out: Mapped[float] = mapped_column(Float, default=0.0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    source: Mapped[str] = mapped_column(String(10), default="user")         # seed | user
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Schedule(Base):
    __tablename__ = "schedules"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    cron: Mapped[str] = mapped_column(String(120))
    timezone: Mapped[str] = mapped_column(String(60), default="Europe/Paris")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    runs_per_pair: Mapped[int] = mapped_column(Integer, default=1)
    task_ids: Mapped[list] = mapped_column(JSON, default=list)
    agent_ids: Mapped[list] = mapped_column(JSON, default=list)
    paused_reason: Mapped[str] = mapped_column(String(300), default="")
    paused_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_fired_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_fire_status: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Launch(Base):
    """Campagne : un ensemble d'essais lancés ensemble (à la main, par planification ou importés)."""
    __tablename__ = "launches"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    trigger: Mapped[str] = mapped_column(String(12), default="manuel")      # manuel | planifie | import
    schedule_id: Mapped[int | None] = mapped_column(ForeignKey("schedules.id"), nullable=True)
    label: Mapped[str] = mapped_column(String(200), default="")
    status: Mapped[str] = mapped_column(String(12), default="en_file")      # en_file | en_cours | terminee | annulee
    estimated_cost: Mapped[float] = mapped_column(Float, default=0.0)
    settings_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Run(Base):
    """Essai : une tâche × un agent × une répétition."""
    __tablename__ = "runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    launch_id: Mapped[int] = mapped_column(ForeignKey("launches.id"), index=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id"), index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), index=True)
    agent_id: Mapped[int] = mapped_column(ForeignKey("agents.id"), index=True)
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    retry_of: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(12), default="queued", index=True)  # queued | running | done | error | canceled
    priority: Mapped[int] = mapped_column(Integer, default=5)
    queued_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    worker_pid: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False)
    cancel_requested_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    verdict_code: Mapped[str] = mapped_column(String(30), default="", index=True)
    verdict_label: Mapped[str] = mapped_column(String(200), default="")
    verdict_by: Mapped[str] = mapped_column(String(10), default="")
    success: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    criteria_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    disagreement: Mapped[bool] = mapped_column(Boolean, default=False)
    outcome_fin: Mapped[str] = mapped_column(String(20), default="")
    outcome_motif: Mapped[str] = mapped_column(String(40), default="")
    outcome_details: Mapped[str] = mapped_column(Text, default="")
    judge_verdict: Mapped[str] = mapped_column(String(12), default="")
    judge_confidence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    judge_goal: Mapped[str] = mapped_column(Text, default="")
    judge_reasoning: Mapped[str] = mapped_column(Text, default="")
    judge_note: Mapped[str] = mapped_column(Text, default="")
    judge_model_id: Mapped[str] = mapped_column(String(200), default="")
    check: Mapped[dict] = mapped_column(JSON, default=dict)

    in_tokens: Mapped[int] = mapped_column(Integer, default=0)
    out_tokens: Mapped[int] = mapped_column(Integer, default=0)
    judge_in_tokens: Mapped[int] = mapped_column(Integer, default=0)
    judge_out_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    duration_s: Mapped[float] = mapped_column(Float, default=0.0)
    n_steps: Mapped[int] = mapped_column(Integer, default=0)
    final_url: Mapped[str] = mapped_column(String(800), default="")
    final_capture: Mapped[str] = mapped_column(String(60), default="")
    video: Mapped[str] = mapped_column(String(60), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    task_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    agent_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)

    site: Mapped[Site] = relationship()
    task: Mapped[Task] = relationship()
    agent: Mapped[Agent] = relationship()

    __table_args__ = (
        Index("ix_runs_agent_finished", "agent_id", "finished_at"),
        Index("ix_runs_site_finished", "site_id", "finished_at"),
        Index("ix_runs_task_finished", "task_id", "finished_at"),
    )


class Step(Base):
    __tablename__ = "steps"
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    n: Mapped[int] = mapped_column(Integer)
    url: Mapped[str] = mapped_column(String(800), default="")
    action: Mapped[str] = mapped_column(String(40), default="")
    params: Mapped[dict] = mapped_column(JSON, default=dict)
    reason: Mapped[str] = mapped_column(Text, default="")
    result: Mapped[str] = mapped_column(Text, default="")
    is_error: Mapped[bool] = mapped_column(Boolean, default=False)
    duration_s: Mapped[float] = mapped_column(Float, default=0.0)
    t_start: Mapped[float] = mapped_column(Float, default=0.0)   # position dans la vidéo (s)
    screenshot: Mapped[str] = mapped_column(String(60), default="")


class Issue(Base):
    """Obstacle relevé sur une page (décrit le site), avec sa gravité et sa correction."""
    __tablename__ = "issues"
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), index=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id"), index=True)
    page_path: Mapped[str] = mapped_column(String(500), default="")
    kind_code: Mapped[str] = mapped_column(String(20), index=True)
    kind_label: Mapped[str] = mapped_column(String(120))
    element: Mapped[str] = mapped_column(String(200), default="")
    sample: Mapped[str] = mapped_column(String(200), default="")
    occurrences: Mapped[int] = mapped_column(Integer, default=1)
    severity: Mapped[str] = mapped_column(String(10))
    advice: Mapped[str] = mapped_column(Text, default="")


class Proof(Base):
    """Pièce : citation du juge, vérifiée (ou rejetée) dans les pages réellement visitées."""
    __tablename__ = "proofs"
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    idx: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(20), default="")
    quote: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text, default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    found_in: Mapped[str] = mapped_column(String(20), default="")
    step_n: Mapped[int | None] = mapped_column(Integer, nullable=True)
    capture: Mapped[str] = mapped_column(String(60), default="")
