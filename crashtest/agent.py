"""Agent de navigation : un modèle (n'importe quel fournisseur, voir providers.py) pilote le navigateur avec des outils."""
import time

from . import audit, browser

SYSTEM_PROMPT = """Tu es un agent IA qui navigue sur un site web pour accomplir une tâche à la place d'un utilisateur.
À chaque étape tu reçois l'URL, la liste numérotée des éléments interactifs, le texte visible et parfois une capture d'écran.
Règles :
- Utilise exactement un outil par réponse, en désignant les éléments par leur numéro [n].
- Les numéros changent à chaque observation : utilise toujours ceux de la dernière observation.
- Si une action échoue, analyse le message d'erreur et essaie autre chose (fermer une fenêtre qui gêne, faire défiler, etc.).
- Ne résous jamais un CAPTCHA ou une vérification anti-robot : abandonne avec le motif "captcha".
- N'utilise que les données fournies dans la tâche, n'invente aucune information personnelle.
- Quand la tâche est entièrement terminée, appelle "terminer"."""

_REASON = {"type": "string", "description": "Pourquoi tu fais cette action, en une phrase courte."}
_ELEMENT = {"type": "integer", "description": "Numéro [n] de l'élément dans la dernière observation."}


def _tool(name, description, properties, required):
    """Outil au format neutre ; chaque fournisseur le traduit dans son propre format."""
    return {"name": name, "description": description,
            "schema": {"type": "object", "properties": {"raison": _REASON, **properties}, "required": ["raison", *required]}}


TOOLS = [
    _tool("cliquer", "Cliquer sur un élément.", {"element": _ELEMENT}, ["element"]),
    _tool("saisir", "Remplacer le contenu d'un champ par un texte.", {
        "element": _ELEMENT,
        "texte": {"type": "string"},
        "valider": {"type": "boolean", "description": "Appuyer sur Entrée après la saisie."},
    }, ["element", "texte"]),
    _tool("choisir_option", "Choisir une option dans une liste déroulante <select>.",
          {"element": _ELEMENT, "option": {"type": "string"}}, ["element", "option"]),
    _tool("defiler", "Faire défiler la page.", {"direction": {"type": "string", "enum": ["bas", "haut"]}}, ["direction"]),
    _tool("attendre", "Attendre que la page change.", {"secondes": {"type": "number"}}, []),
    _tool("page_precedente", "Revenir à la page précédente.", {}, []),
    _tool("terminer", "La tâche est entièrement accomplie.", {"resume": {"type": "string"}}, ["resume"]),
    _tool("abandonner", "Impossible d'accomplir la tâche.", {
        "motif": {"type": "string", "enum": ["captcha", "element_introuvable", "page_bloquee", "information_manquante", "autre"]},
        "details": {"type": "string"},
    }, ["motif", "details"]),
]
TERMINAL = {"terminer", "abandonner"}


class Cancelled(Exception):
    """Essai interrompu à la demande de l'utilisateur."""


def _compact_history(messages):
    """Retire les anciennes captures et résume les anciennes observations pour limiter le coût."""
    for msg in messages:
        if msg["role"] != "user":
            continue
        for i, block in enumerate(msg["content"]):
            if "image" in block:
                msg["content"][i] = {"text": "[capture précédente omise]"}
            elif "text" in block and block["text"].startswith("=== OBSERVATION ==="):
                url_line = block["text"].splitlines()[1]
                msg["content"][i] = {"text": f"=== OBSERVATION (ancienne) === {url_line}"}


def run_task(provider, agent_cfg, run_cfg, report_cfg, page, task, run_dir, log=print, on_step=None, should_stop=None):
    """Fait réaliser une tâche par l'agent. Renvoie le résultat brut de l'essai.

    on_step(step, usage) est appelé après chaque étape (suivi en direct) ; should_stop() permet d'annuler.
    Chaque étape porte "t" : son début en secondes depuis l'ouverture de la page (= position dans la vidéo).
    """
    def record(step):
        step["t"] = t_step
        steps.append(step)
        if on_step:
            on_step(step, dict(usage))

    started = time.time()
    steps, issues, pages = [], {}, []
    usage = {"input": 0, "output": 0}
    outcome = {"fin": "max_etapes", "motif": "", "details": ""}
    messages, pending = [], []

    page.goto(task["start_url"])
    browser.settle(page)

    for n in range(1, int(task.get("max_steps") or run_cfg["max_steps"]) + 1):
        if should_stop and should_stop():
            raise Cancelled()
        t_step = round(time.time() - started, 2)
        obs = browser.observe(page, run_cfg["max_page_text"], report_cfg["screenshot_quality"])
        shot_name = f"etape-{n:02d}.jpg"
        (run_dir / shot_name).write_bytes(obs["screenshot"])
        audit.collect(issues, obs)
        pages.append({"etape": n, "url": obs["url"], "text": obs["text"]})

        content = list(pending)
        if n == 1:
            content.append({"text": f"TÂCHE :\n{task['instruction']}"})
        content.append({"text": browser.format_observation(obs)})
        if agent_cfg["screenshot"]:
            content.append({"image": {"format": "jpeg", "source": {"bytes": obs["screenshot"]}}})
        if not provider.append_only:
            _compact_history(messages)
        messages.append({"role": "user", "content": content})

        t0 = time.time()
        result = provider.chat(agent_cfg["model_id"], SYSTEM_PROMPT, messages, TOOLS, agent_cfg["max_tokens"])
        usage["input"] += result.usage["input"]
        usage["output"] += result.usage["output"]
        messages.append(result.assistant)

        tool_uses = result.tool_calls
        if not tool_uses and result.stop == "refusal":
            outcome = {"fin": "abandonner", "motif": "autre",
                       "details": "Le modèle a refusé de poursuivre (refus de sécurité du fournisseur)."}
            record({"n": n, "url": obs["url"], "action": "abandonner", "params": {"motif": "autre"}, "raison": "",
                    "resultat": outcome["details"], "erreur": True, "capture": shot_name,
                    "duree": round(time.time() - t0, 1)})
            break
        if not tool_uses:
            pending = [{"text": "Réponds en utilisant exactement un outil."}]
            record({"n": n, "url": obs["url"], "action": "(aucune)", "params": {}, "raison": "",
                    "resultat": "Le modèle n'a pas choisi d'outil.", "erreur": True, "capture": shot_name,
                    "duree": round(time.time() - t0, 1)})
            continue

        call = tool_uses[0]
        args = dict(call.input)
        reason = args.pop("raison", "")
        step = {"n": n, "url": obs["url"], "action": call.name, "params": args, "raison": reason,
                "capture": shot_name}

        if call.name in TERMINAL:
            outcome = {"fin": call.name, "motif": args.get("motif", ""),
                       "details": args.get("details") or args.get("resume", "")}
            step.update(resultat=outcome["details"], erreur=False, duree=round(time.time() - t0, 1))
            record(step)
            log(f"    étape {n:2d} : {call.name} — {outcome['details'][:90]}")
            break

        outcome_text, error = browser.execute(page, call.name, args, run_cfg["action_timeout_ms"],
                                              highlight=report_cfg["highlight_actions"])
        step.update(resultat=outcome_text, erreur=error, duree=round(time.time() - t0, 1))
        record(step)
        target = f" [{args['element']}]" if "element" in args else ""
        log(f"    étape {n:2d} : {call.name}{target} — {reason[:80]}{'  ⚠ ' + outcome_text[:80] if error else ''}")

        pending = [{"toolResult": {"toolUseId": call.id, "content": [{"text": outcome_text}],
                                   "status": "error" if error else "success"}}]
        pending += [{"toolResult": {"toolUseId": extra.id,
                                    "content": [{"text": "Ignoré : une seule action par tour."}],
                                    "status": "error"}} for extra in tool_uses[1:]]

    final_shot = "final.jpg"
    page.screenshot(path=str(run_dir / final_shot), type="jpeg", quality=report_cfg["screenshot_quality"])
    final_text = browser.page_text(page, run_cfg["max_page_text"] * 2)
    success, check = browser.check_success(page, task, final_text)
    return {
        "steps": steps,
        "issues": issues,
        "pages": pages,
        "final_text": final_text,
        "usage": usage,
        "outcome": outcome,
        "success": success,
        "check": check,
        "final_url": page.url,
        "final_capture": final_shot,
        "duration": round(time.time() - started, 1),
    }
