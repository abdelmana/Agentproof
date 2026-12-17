"""Juge IA indépendant : décide si la tâche est accomplie, en citant des preuves vérifiées automatiquement."""
import re
import unicodedata

SYSTEM_PROMPT = """Tu es un juge indépendant. Tu vérifies si un agent IA a réellement accompli une tâche sur un site web.
Ne crois pas l'agent sur parole : son message final peut être faux. Base-toi uniquement sur les preuves fournies :
le texte des pages visitées, la capture d'écran finale et le résultat de chaque action.

Verdicts possibles :
- "reussi" : une preuve claire montre que l'objectif FINAL de la tâche est atteint (ex. message de confirmation,
  compte créé, commande validée). Avoir seulement rempli un formulaire ne suffit pas.
- "echec" : les preuves montrent que l'objectif n'est pas atteint (abandon, erreur affichée, étape non validée).
- "incertain" : les preuves ne permettent pas de trancher.

Chaque preuve est une citation EXACTE, copiée mot pour mot depuis un texte de page fourni, avec sa source
(ex. "P3" ou "FINALE"). Les citations sont vérifiées automatiquement : une citation inexacte est rejetée.
Cite aussi les preuves d'échec (message d'erreur, CAPTCHA, champ manquant) quand il y en a.
Réponds uniquement en appelant l'outil "rendre_verdict"."""

# Preuves en champs plats (preuve_1_..., preuve_2_...) : les listes d'objets imbriqués
# sont mal restituées par certains modèles via Converse.
MAX_PROOFS = 3
_PROOF_FIELDS = {}
for _i in range(1, MAX_PROOFS + 1):
    _PROOF_FIELDS |= {
        f"preuve_{_i}_source": {"type": "string", "description": "Page de la preuve : P1, P2... ou FINALE."},
        f"preuve_{_i}_citation": {"type": "string", "description": "Texte copié mot pour mot depuis cette page."},
        f"preuve_{_i}_explication": {"type": "string", "description": "Ce que cette citation prouve."},
    }

VERDICT_TOOL = {
    "name": "rendre_verdict",
    "description": f"Rendre le verdict sur l'accomplissement de la tâche, avec 1 à {MAX_PROOFS} preuves.",
    "schema": {
        "type": "object",
        "properties": {
            "objectif_final": {"type": "string", "description": "Ce qui doit être visible si la tâche est vraiment accomplie."},
            "verdict": {"type": "string", "enum": ["reussi", "echec", "incertain"]},
            "confiance": {"type": "integer", "description": "Confiance de 0 à 100."},
            "raisonnement": {"type": "string", "description": "Explication courte (3 phrases max)."},
            **_PROOF_FIELDS,
        },
        "required": ["objectif_final", "verdict", "confiance", "raisonnement",
                     "preuve_1_source", "preuve_1_citation", "preuve_1_explication"],
    },
}

LABELS = {"reussi": "Réussi", "echec": "Échec", "incertain": "Incertain"}


def _norm(text):
    text = unicodedata.normalize("NFKC", text or "").lower()
    text = re.sub(r"[’‘`´]", "'", text)
    text = re.sub(r"[«»“”]", '"', text)
    return re.sub(r"\s+", " ", text).strip()


def _sources(run):
    """Pages vues pendant l'essai, numérotées P1, P2... (sans doublons), plus la page FINALE."""
    sources, seen = {}, set()
    for page in run["pages"]:
        key = (page["url"], page["text"])
        if key in seen:
            continue
        seen.add(key)
        sources[f"P{len(sources) + 1}"] = page
    sources["FINALE"] = {"etape": "fin", "url": run["final_url"], "text": run["final_text"]}
    return sources


def _journal(run):
    lines = []
    for s in run["steps"]:
        params = ", ".join(f"{k}={v!r}" for k, v in s["params"].items())
        lines.append(f"étape {s['n']} : {s['action']}({params}) -> {s.get('resultat', '')}")
    return "\n".join(lines) or "(aucune action)"


def _prompt(task, run, sources, page_excerpt):
    parts = [
        f"TÂCHE DONNÉE À L'AGENT :\n{task['instruction']}",
        f"\nJOURNAL DES ACTIONS :\n{_journal(run)}",
        f"\nFIN DE L'ESSAI : {run['outcome']['fin']} {run['outcome'].get('motif', '')}".rstrip(),
        f"Message final de l'agent (non fiable) : {run['outcome'].get('details', '')}",
        "\nTEXTES DES PAGES VISITÉES :",
    ]
    for sid, page in sources.items():
        limit = None if sid == "FINALE" else page_excerpt
        parts.append(f"\n[{sid}] étape {page['etape']} — {page['url']}\n{page['text'][:limit]}")
    parts.append("\nLa capture d'écran jointe montre la page FINALE.")
    return "\n".join(parts)


def _proofs(answer):
    proofs = []
    for i in range(1, MAX_PROOFS + 1):
        quote = str(answer.get(f"preuve_{i}_citation") or "").strip()
        if quote:
            proofs.append({"source": str(answer.get(f"preuve_{i}_source") or ""), "citation": quote,
                           "ce_que_ca_prouve": str(answer.get(f"preuve_{i}_explication") or "")})
    return proofs


def _verify(proofs, sources):
    """Marque chaque preuve comme vérifiée si la citation figure vraiment dans la page citée (ou une autre)."""
    texts = {sid: _norm(p["text"]) for sid, p in sources.items()}
    checked = []
    for proof in proofs:
        quote = _norm(proof.get("citation", ""))
        source = str(proof.get("source", "")).strip().upper()
        found_in = None
        if len(quote) >= 4:
            if quote in texts.get(source, ""):
                found_in = source
            else:
                found_in = next((sid for sid, t in texts.items() if quote in t), None)
        etape = sources[found_in]["etape"] if found_in else None
        checked.append({**proof, "verifiee": found_in is not None, "trouvee_dans": found_in or "",
                        "etape": etape if isinstance(etape, int) else None})
    return checked


def evaluate(provider, judge_cfg, task, run, final_screenshot):
    """Demande le verdict au juge et vérifie ses preuves. Renvoie un dict prêt pour le rapport."""
    sources = _sources(run)
    content = [{"text": _prompt(task, run, sources, judge_cfg["page_excerpt_chars"])}]
    if final_screenshot:
        content.append({"image": {"format": "jpeg", "source": {"bytes": final_screenshot}}})
    messages = [{"role": "user", "content": content}]
    usage = {"input": 0, "output": 0}

    answer = None
    for _ in range(2):
        result = provider.chat(judge_cfg["model_id"], SYSTEM_PROMPT, messages, [VERDICT_TOOL], judge_cfg["max_tokens"])
        usage["input"] += result.usage["input"]
        usage["output"] += result.usage["output"]
        answer = next((c.input for c in result.tool_calls if c.name == "rendre_verdict"), None)
        if answer:
            break
        messages += [result.assistant, {"role": "user", "content": [{"text": "Appelle l'outil rendre_verdict."}]}]

    if not answer:
        return {"verdict": "incertain", "verdict_modele": "", "confiance": 0, "objectif_final": "",
                "raisonnement": "Le juge n'a pas rendu de verdict.", "preuves": [], "usage": usage,
                "model_id": judge_cfg["model_id"], "note": ""}

    proofs = _verify(_proofs(answer), sources)
    verdict = answer.get("verdict", "incertain")
    if verdict not in LABELS:
        verdict = "incertain"
    try:
        confidence = max(0, min(100, int(answer.get("confiance", 0))))
    except (TypeError, ValueError):
        confidence = 0
    note = ""
    if verdict == "reussi" and not any(p["verifiee"] for p in proofs):
        verdict, note = "incertain", "Aucune preuve de réussite n'a pu être retrouvée dans les pages : verdict ramené à « incertain »."
    elif verdict == "reussi" and confidence < judge_cfg["min_confidence"]:
        verdict, note = "incertain", f"Confiance {confidence} % inférieure au seuil de {judge_cfg['min_confidence']} %."
    return {
        "verdict": verdict,
        "verdict_modele": answer.get("verdict", ""),
        "confiance": confidence,
        "objectif_final": answer.get("objectif_final", ""),
        "raisonnement": answer.get("raisonnement", ""),
        "preuves": proofs,
        "note": note,
        "usage": usage,
        "model_id": judge_cfg["model_id"],
    }
