"""Diagnostic statique : relève sur chaque page vue ce qui gêne les agents, avec un conseil de correction."""
from urllib.parse import urlparse

# type de problème -> (gravité, conseil)
RULES = {
    "CAPTCHA / vérification anti-robot": (
        "bloquant",
        "Les agents légitimes ne résolvent pas les CAPTCHA. Proposez une alternative : compte authentifié, "
        "Web Bot Auth (agents signés) ou détection côté serveur sans défi visuel.",
    ),
    "Fenêtre plein écran qui bloque la page": (
        "bloquant",
        "Évitez les bannières plein écran. Si elle est nécessaire, donnez-lui un bouton <button> clairement "
        "nommé (« Accepter les cookies ») et role=\"dialog\" avec aria-label.",
    ),
    "Élément interactif sans nom accessible": (
        "élevé",
        "Ajoutez un texte visible ou un aria-label (ex. aria-label=\"Ajouter au panier\"). "
        "Sans nom, un agent ne sait pas à quoi sert l'élément.",
    ),
    "Champ de formulaire sans étiquette": (
        "élevé",
        "Associez un <label for=...> ou un aria-label au champ. Une indication (placeholder) ne suffit pas.",
    ),
    "Élément cliquable non sémantique": (
        "moyen",
        "Utilisez <button> ou <a href>. À défaut : role=\"button\", tabindex=\"0\" et un nom accessible. "
        "Pour une date, préférez <input type=\"date\">.",
    ),
}
SEVERITY_ORDER = {"bloquant": 0, "élevé": 1, "moyen": 2}


def collect(issues, obs):
    """Ajoute à `issues` (dict) les problèmes vus dans une observation."""
    page = urlparse(obs["url"]).path or "/"
    seen = {}

    def add(kind, element, sample=""):
        key = (page, kind, element)
        seen.setdefault(key, {"count": 0, "sample": sample})
        seen[key]["count"] += 1

    if obs["captcha"]:
        add("CAPTCHA / vérification anti-robot", "page")
    for overlay in obs["overlays"]:
        add("Fenêtre plein écran qui bloque la page", overlay)
    for e in obs["elements"]:
        if not e["name"] and not e["text"] and e["tag"] not in ("input", "select", "textarea"):
            add("Élément interactif sans nom accessible", e["descriptor"])
        if not e["labelled"]:
            add("Champ de formulaire sans étiquette", e["descriptor"], e["placeholder"])
        if not e["semantic"]:
            add("Élément cliquable non sémantique", e["descriptor"], e["text"])

    for (pg, kind, element), info in seen.items():
        key = (pg, kind, element)
        current = issues.get(key)
        if current is None:
            severity, advice = RULES[kind]
            issues[key] = {
                "page": pg, "probleme": kind, "element": element, "exemple": info["sample"],
                "occurrences": info["count"], "gravite": severity, "conseil": advice,
            }
        else:
            current["occurrences"] = max(current["occurrences"], info["count"])


def merge(target, source):
    for key, issue in source.items():
        if key in target:
            target[key]["occurrences"] = max(target[key]["occurrences"], issue["occurrences"])
        else:
            target[key] = dict(issue)


def sorted_issues(issues):
    return sorted(issues.values(), key=lambda i: (SEVERITY_ORDER[i["gravite"]], i["page"], i["probleme"]))
