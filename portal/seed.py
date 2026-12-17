"""Données de départ au premier lancement : espace par défaut, agents de config.toml, boutique démo."""
from sqlalchemy import select

from . import settings
from .db import session_scope
from .models import Agent, Site, Task, Workspace

DEMO_TEST_DATA = {"Nom": "Jean Test", "E-mail": "jean.test@example.com", "Adresse": "1 rue de l'Exemple, 75000 Paris"}
DEMO_INSTRUCTION = ("Achète un « Casque Audio Pro ». Choisis le 15 du mois comme jour de livraison "
                    "(le premier mois proposé convient). Valide la commande jusqu'à la page de confirmation.")


def run():
    cfg = settings.cfg()
    with session_scope() as s:
        ws = s.scalar(select(Workspace).where(Workspace.slug == settings.DEFAULT_WORKSPACE))
        # Agents créés avant l'arrivée des fournisseurs : rattachés au fournisseur par défaut.
        for agent in s.scalars(select(Agent).where(Agent.provider == "")).all():
            agent.provider = cfg["default_provider"]
        if ws is None:
            ws = Workspace(slug=settings.DEFAULT_WORKSPACE, name="Mon espace")
            s.add(ws)
            s.flush()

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
                ("Boutique démo — piégée", traps, "Les 4 pièges activés : bannière, bouton sans nom, calendrier, CAPTCHA."),
                ("Boutique démo — corrigée", {k: False for k in traps}, "Même boutique, pièges retirés (démo avant/après)."),
            ):
                site = Site(workspace_id=ws.id, name=name, base_url="{demo_url}", kind="demo", ownership="proprietaire",
                            demo_traps=site_traps, notes=note)
                s.add(site)
                s.flush()
                s.add(Task(workspace_id=ws.id, site_id=site.id, name="Achat complet", template="commande_complete",
                           start_url="{demo_url}/index.html", instruction=DEMO_INSTRUCTION, test_data=DEMO_TEST_DATA,
                           safety_level="transactionnel", importance=2, runs_per_agent=1, agent_ids=agent_ids))
