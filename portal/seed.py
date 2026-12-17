"""Seed data on first start: default workspace, agents from config.toml, demo shop."""
from sqlalchemy import select

from . import settings
from .db import session_scope
from .models import Agent, Site, Task, Workspace

WORKSPACE_NAME = "My workspace"
DEMO_TEST_DATA = {"Name": "John Test", "Email": "john.test@example.com", "Address": "1 Example Street, 75000 Paris"}
DEMO_INSTRUCTION = ("Buy a \"Pro Audio Headset\". Pick the 15th of the month as the delivery day "
                    "(the first month offered is fine). Place the order, up to the confirmation page.")
DEMO_TASK_NAME = "Full checkout"
TRAPPED_NAME, FIXED_NAME = "Demo shop — trapped", "Demo shop — fixed"
TRAPPED_NOTE = "All 4 traps enabled: banner, unnamed button, calendar, CAPTCHA."
FIXED_NOTE = "Same shop, traps removed (before/after demo)."

# French seed data from earlier versions, migrated once to English (the demo shop is now in English).
LEGACY_WORKSPACE_NAME = "Mon espace"
LEGACY_SITES = {"Boutique démo — piégée": (TRAPPED_NAME, TRAPPED_NOTE),
                "Boutique démo — corrigée": (FIXED_NAME, FIXED_NOTE)}
LEGACY_NOTES = {"Les 4 pièges activés : bannière, bouton sans nom, calendrier, CAPTCHA.": TRAPPED_NOTE,
                "Même boutique, pièges retirés (démo avant/après).": FIXED_NOTE}
LEGACY_TASK_NAME = "Achat complet"
LEGACY_INSTRUCTION = ("Achète un « Casque Audio Pro ». Choisis le 15 du mois comme jour de livraison "
                      "(le premier mois proposé convient). Valide la commande jusqu'à la page de confirmation.")
LEGACY_TEST_DATA = {"Nom": "Jean Test", "E-mail": "jean.test@example.com", "Adresse": "1 rue de l'Exemple, 75000 Paris"}
LEGACY_KEYS = {"Nom": "Name", "E-mail": "Email", "Adresse": "Address"}


def _migrate_french_demo(s, ws):
    """One-time migration: renames the French demo sites/tasks so existing installs work with the English shop."""
    if ws.name == LEGACY_WORKSPACE_NAME:
        ws.name = WORKSPACE_NAME
    demo_sites = s.scalars(select(Site).where(Site.workspace_id == ws.id, Site.kind == "demo")).all()
    for site in demo_sites:
        if site.name in LEGACY_SITES:
            site.name = LEGACY_SITES[site.name][0]
        if site.notes in LEGACY_NOTES:
            site.notes = LEGACY_NOTES[site.notes]
    ids = [site.id for site in demo_sites]
    if not ids:
        return
    for task in s.scalars(select(Task).where(Task.site_id.in_(ids))).all():
        if task.name == LEGACY_TASK_NAME:
            task.name = DEMO_TASK_NAME
        if task.instruction.strip() == LEGACY_INSTRUCTION:
            task.instruction = DEMO_INSTRUCTION
        data = dict(task.test_data or {})
        if data == LEGACY_TEST_DATA:
            task.test_data = dict(DEMO_TEST_DATA)
        elif any(k in data for k in LEGACY_KEYS):
            task.test_data = {LEGACY_KEYS.get(k, k): v for k, v in data.items()}


def run():
    cfg = settings.cfg()
    with session_scope() as s:
        ws = s.scalar(select(Workspace).where(Workspace.slug == settings.DEFAULT_WORKSPACE))
        # Agents created before providers existed: attached to the default provider.
        for agent in s.scalars(select(Agent).where(Agent.provider == "")).all():
            agent.provider = cfg["default_provider"]
        if ws is None:
            ws = Workspace(slug=settings.DEFAULT_WORKSPACE, name=WORKSPACE_NAME)
            s.add(ws)
            s.flush()
        _migrate_french_demo(s, ws)

        if s.scalar(select(Agent.id).where(Agent.workspace_id == ws.id).limit(1)) is None:
            for a in cfg["raw_agents"]:
                s.add(Agent(workspace_id=ws.id, name=a["name"], provider=a["provider"], model_id=a["model_id"], screenshot=a["screenshot"],
                            max_tokens=a["max_tokens"], price_in=a["price_input_per_mtok"],
                            price_out=a["price_output_per_mtok"], enabled=a["enabled"], source="seed"))
            s.flush()

        if s.scalar(select(Site.id).where(Site.workspace_id == ws.id, Site.kind == "demo").limit(1)) is None:
            agent_ids = [a.id for a in s.scalars(select(Agent).where(Agent.workspace_id == ws.id, Agent.enabled)).all()]
            traps = dict(cfg["demo_site"]["traps"])
            for name, site_traps, note in (
                (TRAPPED_NAME, traps, TRAPPED_NOTE),
                (FIXED_NAME, {k: False for k in traps}, FIXED_NOTE),
            ):
                site = Site(workspace_id=ws.id, name=name, base_url="{demo_url}", kind="demo", ownership="proprietaire",
                            demo_traps=site_traps, notes=note)
                s.add(site)
                s.flush()
                s.add(Task(workspace_id=ws.id, site_id=site.id, name=DEMO_TASK_NAME, template="commande_complete",
                           start_url="{demo_url}/index.html", instruction=DEMO_INSTRUCTION, test_data=dict(DEMO_TEST_DATA),
                           safety_level="transactionnel", importance=2, runs_per_agent=1, agent_ids=agent_ids))
