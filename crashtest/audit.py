"""Static diagnostics: flags on every page seen what gets in the way of agents, with a fix suggestion."""
from urllib.parse import urlparse

# issue label -> (severity, advice). Severity codes stay in French (stored in the database).
RULES = {
    "CAPTCHA / anti-bot check": (
        "bloquant",
        "Legitimate agents do not solve CAPTCHAs. Offer an alternative: an authenticated account, "
        "Web Bot Auth (signed agents) or server-side detection without a visual challenge.",
    ),
    "Full-screen overlay blocking the page": (
        "bloquant",
        "Avoid full-screen banners. If one is required, give it a clearly named <button> "
        "(\"Accept cookies\") and role=\"dialog\" with an aria-label.",
    ),
    "Interactive element without an accessible name": (
        "élevé",
        "Add visible text or an aria-label (e.g. aria-label=\"Add to cart\"). "
        "Without a name, an agent cannot tell what the element does.",
    ),
    "Form field without a label": (
        "élevé",
        "Associate a <label for=...> or an aria-label with the field. A placeholder is not enough.",
    ),
    "Non-semantic clickable element": (
        "moyen",
        "Use <button> or <a href>. Failing that: role=\"button\", tabindex=\"0\" and an accessible name. "
        "For a date, prefer <input type=\"date\">.",
    ),
}
SEVERITY_ORDER = {"bloquant": 0, "élevé": 1, "moyen": 2}

# Labels used before the English translation (old imported reports and old database rows).
LEGACY_LABELS = {
    "CAPTCHA / vérification anti-robot": "CAPTCHA / anti-bot check",
    "Fenêtre plein écran qui bloque la page": "Full-screen overlay blocking the page",
    "Élément interactif sans nom accessible": "Interactive element without an accessible name",
    "Champ de formulaire sans étiquette": "Form field without a label",
    "Élément cliquable non sémantique": "Non-semantic clickable element",
}


def rule(label):
    """(severity, advice) for a label, English or legacy French; None if unknown."""
    return RULES.get(LEGACY_LABELS.get(label, label))


def collect(issues, obs):
    """Adds to `issues` (dict) the problems seen in one observation."""
    page = urlparse(obs["url"]).path or "/"
    seen = {}

    def add(kind, element, sample=""):
        key = (page, kind, element)
        seen.setdefault(key, {"count": 0, "sample": sample})
        seen[key]["count"] += 1

    if obs["captcha"]:
        add("CAPTCHA / anti-bot check", "page")
    for overlay in obs["overlays"]:
        add("Full-screen overlay blocking the page", overlay)
    for e in obs["elements"]:
        if not e["name"] and not e["text"] and e["tag"] not in ("input", "select", "textarea"):
            add("Interactive element without an accessible name", e["descriptor"])
        if not e["labelled"]:
            add("Form field without a label", e["descriptor"], e["placeholder"])
        if not e["semantic"]:
            add("Non-semantic clickable element", e["descriptor"], e["text"])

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
