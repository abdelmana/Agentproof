"""Garde-fous : adresses e-mail réelles, consentement, robots.txt."""
import re
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)")


def real_emails(texts, allowed_domains):
    """Adresses qui ne sont pas sur un domaine de test autorisé (ex. example.com)."""
    allowed = {d.lower() for d in allowed_domains}
    found = []
    for text in texts:
        for match in EMAIL_RE.finditer(text or ""):
            domain = match.group(1).lower()
            if domain not in allowed and match.group(0) not in found:
                found.append(match.group(0))
    return found


def task_problems(task, site, allowed_domains):
    """Liste des problèmes bloquants pour enregistrer ou lancer une tâche (codes + messages)."""
    problems = []
    texts = [task.instruction, task.stop_point, *[str(v) for v in (task.test_data or {}).values()]]
    emails = real_emails(texts, allowed_domains)
    if emails and not task.own_email_ack:
        problems.append({
            "code": "email_reel",
            "message": "Adresse(s) qui semblent réelles : " + ", ".join(emails)
                       + ". Utilisez une adresse de test (@example.com) ou confirmez que vous la contrôlez.",
        })
    if task.safety_level == "transactionnel" and site.kind != "demo" and site.ownership != "proprietaire":
        if not (task.consent_by.strip() and task.consent_date.strip()):
            problems.append({
                "code": "consentement",
                "message": "Une tâche transactionnelle sur un site tiers exige l'accord écrit du propriétaire "
                           "(nom de la personne et date).",
            })
    return problems


def robots_allows(url, timeout=5.0):
    """True si robots.txt autorise l'accès à l'URL (ou s'il est absent / injoignable)."""
    parts = urlparse(url)
    robots_url = f"{parts.scheme}://{parts.netloc}/robots.txt"
    try:
        response = httpx.get(robots_url, timeout=timeout, follow_redirects=True)
    except httpx.HTTPError:
        return True
    if response.status_code >= 400:
        return True
    parser = RobotFileParser()
    parser.parse(response.text.splitlines())
    return parser.can_fetch("*", url)


def domain_of(url):
    return (urlparse(url).hostname or "").removeprefix("www.")
