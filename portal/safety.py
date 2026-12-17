"""Safeguards: real email addresses, consent, robots.txt."""
import re
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)")


def real_emails(texts, allowed_domains):
    """Addresses that are not on an allowed test domain (e.g. example.com)."""
    allowed = {d.lower() for d in allowed_domains}
    found = []
    for text in texts:
        for match in EMAIL_RE.finditer(text or ""):
            domain = match.group(1).lower()
            if domain not in allowed and match.group(0) not in found:
                found.append(match.group(0))
    return found


def task_problems(task, site, allowed_domains):
    """Blocking problems for saving or launching a task (codes + messages)."""
    problems = []
    texts = [task.instruction, task.stop_point, *[str(v) for v in (task.test_data or {}).values()]]
    emails = real_emails(texts, allowed_domains)
    if emails and not task.own_email_ack:
        problems.append({
            "code": "email_reel",
            "message": "Address(es) that look real: " + ", ".join(emails)
                       + ". Use a test address (@example.com) or confirm that you control it.",
        })
    if task.safety_level == "transactionnel" and site.kind != "demo" and site.ownership != "proprietaire":
        if not (task.consent_by.strip() and task.consent_date.strip()):
            problems.append({
                "code": "consentement",
                "message": "A transactional task on a third-party site requires the owner's written consent "
                           "(name of the person and date).",
            })
    return problems


def robots_allows(url, timeout=5.0):
    """True if robots.txt allows access to the URL (or if it is missing / unreachable)."""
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
