"""Routes REST du portail (préfixe /api)."""
from fastapi import APIRouter

from . import agents, launches, runs, schedules, sites, stats, system, tasks

router = APIRouter(prefix="/api")
for module in (system, sites, tasks, agents, launches, runs, schedules, stats):
    router.include_router(module.router)
