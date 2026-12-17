"""Application FastAPI : API, médias des essais, interface construite (web/dist)."""
import logging
import re
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import db, scheduler, seed, settings
from .api import router
from .deps import get_or_404, workspace_id
from .models import Run
from .supervisor import recover, supervisor

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
MEDIA_NAME = re.compile(r"^(etape-\d{2,3}\.jpg|final\.jpg|piece-\d\.jpg|video\.webm|pages\.json|worker\.log)$")


@asynccontextmanager
async def lifespan(_app):
    db.init()
    seed.run()
    recover()
    supervisor.start()
    scheduler.start()
    yield
    scheduler.scheduler.shutdown(wait=False)
    supervisor.stop()


app = FastAPI(title="Agentproof — portail", lifespan=lifespan)
app.include_router(router)


@app.get("/media/{run_id}/{name}")
def media(run_id: int, name: str, ws=Depends(workspace_id)):
    if not MEDIA_NAME.match(name):
        raise HTTPException(404)
    with db.session_scope() as s:
        get_or_404(s, Run, run_id, ws)
    path = settings.media_dir(ws, run_id) / name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path, headers={"Cache-Control": "no-store" if name == "worker.log" else "max-age=3600"})


if settings.WEB_DIST.exists():
    app.mount("/assets", StaticFiles(directory=settings.WEB_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        candidate = settings.WEB_DIST / path
        if path and candidate.is_file() and settings.WEB_DIST in candidate.resolve().parents:
            return FileResponse(candidate)
        return FileResponse(settings.WEB_DIST / "index.html", headers={"Cache-Control": "no-store"})
