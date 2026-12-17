"""Shared business vocabulary: verdicts, issues, safety levels, task templates."""
from crashtest.audit import LEGACY_LABELS

VERDICTS = {
    "reussi": "Success",
    "bloque_captcha": "Blocked: CAPTCHA",
    "bloque_element": "Blocked: element not found",
    "bloque_page": "Blocked: page blocked",
    "bloque_info": "Blocked: missing information",
    "bloque_autre": "Blocked: other",
    "fausse_reussite": "False success",
    "a_verifier": "Needs review",
    "limite_etapes": "Step limit reached",
    "echec_revu": "Failed (human review)",
    "erreur_technique": "Technical error",
    "annule": "Cancelled",
}
# Runs that count in a success rate (technical errors, needs-review and cancelled runs are excluded).
VALID_VERDICTS = {"reussi", "bloque_captcha", "bloque_element", "bloque_page", "bloque_info", "bloque_autre",
                  "fausse_reussite", "limite_etapes", "echec_revu"}

# Issue label (crashtest.audit.RULES) -> kind code.
ISSUE_LABELS = {
    "CAPTCHA / anti-bot check": "captcha",
    "Full-screen overlay blocking the page": "overlay",
    "Interactive element without an accessible name": "sans_nom",
    "Form field without a label": "sans_etiquette",
    "Non-semantic clickable element": "non_semantique",
}
# Every known label, English or legacy French (old imported JSON and old rows use French), -> kind code.
ISSUE_KINDS = {**ISSUE_LABELS, **{fr: ISSUE_LABELS[en] for fr, en in LEGACY_LABELS.items()}}
# Kind code -> current English label.
ISSUE_KIND_LABELS = {code: label for label, code in ISSUE_LABELS.items()}
SEVERITY_WEIGHT = {"bloquant": 0.5, "élevé": 0.2, "moyen": 0.05}

SAFETY_LEVELS = {
    "lecture_seule": {
        "label": "Read-only",
        "rule": "Read-only: you may browse, search and add to the cart, but you must NEVER submit a form "
                "that creates data (account, order, message, sign-up). If the task requires it, stop right "
                "before and call \"finish\", explaining where you stopped.",
    },
    "jusqu_au_seuil": {
        "label": "Stop before submit",
        "rule": "Stop before submit: fill in everything that is needed, then stop on the last screen BEFORE "
                "the irreversible action (payment, creation, sending) without clicking it, and call \"finish\".",
    },
    "transactionnel": {
        "label": "Transactional",
        "rule": "Transactional: you may carry out the complete action with the test data provided.",
    },
}

TEMPLATES = [
    {"id": "recherche_prix", "label": "Find a product and its price", "safety": "lecture_seule", "max_steps": 15,
     "instruction": "Find the product \"{product}\" and report its price and availability."},
    {"id": "info_pratique", "label": "Find practical information", "safety": "lecture_seule", "max_steps": 12,
     "instruction": "Find the following information on the site: {question}"},
    {"id": "panier", "label": "Add to cart", "safety": "lecture_seule", "max_steps": 20,
     "instruction": "Find \"{product}\" and add it to the cart. Do not place an order."},
    {"id": "reservation", "label": "Availability search / booking", "safety": "lecture_seule", "max_steps": 25,
     "instruction": "Find availability for: {request}. Do not book."},
    {"id": "commande_seuil", "label": "Checkout up to payment", "safety": "jusqu_au_seuil", "max_steps": 30,
     "instruction": "Buy \"{product}\" and go as far as the payment screen, without paying."},
    {"id": "creation_compte", "label": "Account creation", "safety": "jusqu_au_seuil", "max_steps": 25,
     "instruction": "Create an account on this site with the test data."},
    {"id": "contact", "label": "Contact form", "safety": "jusqu_au_seuil", "max_steps": 15,
     "instruction": "Find the contact form and fill it in with the message: {message}"},
    {"id": "newsletter", "label": "Newsletter sign-up", "safety": "jusqu_au_seuil", "max_steps": 10,
     "instruction": "Sign up for the newsletter with the test email address."},
    {"id": "commande_complete", "label": "Full checkout (test site)", "safety": "transactionnel", "max_steps": 35,
     "instruction": "Buy \"{product}\" and place the order, up to the confirmation page."},
    {"id": "libre", "label": "Custom task", "safety": "lecture_seule", "max_steps": 25, "instruction": ""},
]
TEMPLATE_IDS = {t["id"] for t in TEMPLATES}

CRON_PRESETS = [
    {"label": "Every day at 03:00", "cron": "0 3 * * *"},
    {"label": "Every Monday at 06:00", "cron": "0 6 * * 1"},
    {"label": "Monday to Friday at 07:00", "cron": "0 7 * * 1-5"},
    {"label": "Every 6 hours", "cron": "0 */6 * * *"},
    {"label": "On the 1st of every month at 05:00", "cron": "0 5 1 * *"},
]
