"""Vocabulaire métier partagé : verdicts, obstacles, niveaux de sécurité, modèles de tâche."""

VERDICTS = {
    "reussi": "Réussi",
    "bloque_captcha": "Bloqué : CAPTCHA",
    "bloque_element": "Bloqué : élément introuvable",
    "bloque_page": "Bloqué : page bloquée",
    "bloque_info": "Bloqué : information manquante",
    "bloque_autre": "Bloqué : autre",
    "fausse_reussite": "Fausse réussite",
    "a_verifier": "À vérifier",
    "limite_etapes": "Limite d'étapes",
    "echec_revu": "Échec (revue humaine)",
    "erreur_technique": "Erreur technique",
    "annule": "Annulé",
}
# Essais qui comptent dans un taux de réussite (erreur technique, à vérifier et annulé en sont exclus).
VALID_VERDICTS = {"reussi", "bloque_captcha", "bloque_element", "bloque_page", "bloque_info", "bloque_autre",
                  "fausse_reussite", "limite_etapes", "echec_revu"}

ISSUE_KINDS = {
    "CAPTCHA / vérification anti-robot": "captcha",
    "Fenêtre plein écran qui bloque la page": "overlay",
    "Élément interactif sans nom accessible": "sans_nom",
    "Champ de formulaire sans étiquette": "sans_etiquette",
    "Élément cliquable non sémantique": "non_semantique",
}
SEVERITY_WEIGHT = {"bloquant": 0.5, "élevé": 0.2, "moyen": 0.05}

SAFETY_LEVELS = {
    "lecture_seule": {
        "label": "Lecture seule",
        "rule": "Lecture seule : tu peux naviguer, rechercher et ajouter au panier, mais tu ne dois JAMAIS envoyer "
                "un formulaire qui crée des données (compte, commande, message, inscription). Si la tâche l'exige, "
                "arrête-toi juste avant et appelle « terminer » en expliquant où tu t'es arrêté.",
    },
    "jusqu_au_seuil": {
        "label": "Jusqu'au seuil",
        "rule": "Jusqu'au seuil : remplis tout ce qui est nécessaire, puis arrête-toi sur le dernier écran AVANT "
                "l'action irréversible (paiement, création, envoi) sans cliquer dessus, et appelle « terminer ».",
    },
    "transactionnel": {
        "label": "Transactionnel",
        "rule": "Transactionnel : tu peux réaliser l'action complète avec les données de test fournies.",
    },
}

TEMPLATES = [
    {"id": "recherche_prix", "label": "Rechercher un produit et son prix", "safety": "lecture_seule", "max_steps": 15,
     "instruction": "Trouve le produit « {produit} » et indique son prix et sa disponibilité."},
    {"id": "info_pratique", "label": "Trouver une information pratique", "safety": "lecture_seule", "max_steps": 12,
     "instruction": "Trouve l'information suivante sur le site : {question}"},
    {"id": "panier", "label": "Ajouter au panier", "safety": "lecture_seule", "max_steps": 20,
     "instruction": "Trouve « {produit} » et ajoute-le au panier. Ne commande pas."},
    {"id": "reservation", "label": "Recherche de disponibilité / réservation", "safety": "lecture_seule", "max_steps": 25,
     "instruction": "Trouve une disponibilité pour : {demande}. Ne réserve pas."},
    {"id": "commande_seuil", "label": "Tunnel de commande jusqu'au paiement", "safety": "jusqu_au_seuil", "max_steps": 30,
     "instruction": "Achète « {produit} » et va jusqu'à l'écran de paiement, sans payer."},
    {"id": "creation_compte", "label": "Création de compte", "safety": "jusqu_au_seuil", "max_steps": 25,
     "instruction": "Crée un compte sur ce site avec les données de test."},
    {"id": "contact", "label": "Formulaire de contact", "safety": "jusqu_au_seuil", "max_steps": 15,
     "instruction": "Trouve le formulaire de contact et remplis-le avec le message : {message}"},
    {"id": "newsletter", "label": "Inscription newsletter", "safety": "jusqu_au_seuil", "max_steps": 10,
     "instruction": "Inscris-toi à la newsletter avec l'e-mail de test."},
    {"id": "commande_complete", "label": "Commande complète (site de test)", "safety": "transactionnel", "max_steps": 35,
     "instruction": "Achète « {produit} » et valide la commande jusqu'à la page de confirmation."},
    {"id": "libre", "label": "Tâche libre", "safety": "lecture_seule", "max_steps": 25, "instruction": ""},
]
TEMPLATE_IDS = {t["id"] for t in TEMPLATES}

CRON_PRESETS = [
    {"label": "Chaque jour à 03:00", "cron": "0 3 * * *"},
    {"label": "Chaque lundi à 06:00", "cron": "0 6 * * 1"},
    {"label": "Du lundi au vendredi à 07:00", "cron": "0 7 * * 1-5"},
    {"label": "Toutes les 6 heures", "cron": "0 */6 * * *"},
    {"label": "Le 1er de chaque mois à 05:00", "cron": "0 5 1 * *"},
]
