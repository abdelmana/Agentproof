# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

FastAPI (Python) + React + TypeScript (Vite), base SQLite, planificateur intégré. Le backend réutilise directement le moteur (`crashtest/` : Playwright + fournisseurs de modèles interchangeables). Exécution en local sur le poste (http://localhost) dans un premier temps ; hébergement distant non décidé.

## Users

- **Maintenant :** l'opérateur du produit et son équipe. Ils lancent des crash-tests, préparent des audits, des démos et un « baromètre » public des sites prêts pour les agents IA.
- **Plus tard (à prévoir dans le modèle de données, pas encore construit) :** des clients en libre-service — e-commerçants, éditeurs SaaS, agences web — qui suivent leurs propres sites dans un espace séparé. Pas de connexion ni de comptes pour l'instant.

## Product Purpose

Envoyer de vrais agents IA (Claude, GPT, Llama, Mistral… via Anthropic, OpenAI, Bedrock ou tout point d'accès compatible) réaliser de vraies tâches sur un site web — achat, inscription, recherche — et mesurer s'ils y arrivent, où ils bloquent et comment corriger le site. Le portail permet de saisir un site, définir des tâches, choisir les agents, planifier les tests, revoir chaque exécution avec ses preuves et suivre les résultats dans des tableaux de bord (par agent, par erreur, par site).

Succès : un opérateur passe de « une URL » à « un verdict prouvé et des corrections concrètes » sans toucher au terminal.

## Positioning

Les outils voisins (Cloudflare « Is It Agent Ready? », catégorie Agentic Browsing de Lighthouse) vérifient des fichiers et des standards. Ce produit fait réaliser une tâche réelle par de vrais agents, puis un juge IA indépendant rend un verdict dont chaque preuve (citation exacte) est vérifiée automatiquement dans les pages réellement visitées. Sans preuve vérifiée, pas de « réussi ».

## Operating Context

- Un essai = une tâche × un agent : navigation pilotée par le modèle, vidéo, capture à chaque étape, raison de chaque action, diagnostic des obstacles (CAPTCHA, fenêtres bloquantes, éléments sans nom accessible, champs sans étiquette, éléments non sémantiques) avec conseil de correction.
- Verdicts : Réussi, Bloqué (CAPTCHA, information manquante, page bloquée…), Fausse réussite (l'agent croit avoir fini), À vérifier (preuves insuffisantes), Limite d'étapes, Erreur technique.
- Une boutique démo locale avec 4 pièges activables sert aux démos avant/après.
- Les tests sur des sites tiers sont en lecture seule par défaut ; créer de vrais comptes ou commandes n'est fait qu'avec l'accord du propriétaire.

## Capabilities and Constraints

- Réglages globaux (accès AWS, juge, paramètres d'exécution, rapport) dans `config.toml` ; les données du portail (sites, tâches, agents, planifications, exécutions) en base.
- Accès modèle : fournisseurs déclarés dans `config.toml` (Anthropic, AWS Bedrock, OpenAI, points d'accès compatibles OpenAI) ; les clés restent dans `.env`. Les essais coûtent de l'argent (ordre de 0,20 $ par essai) : le coût doit rester visible.
- Une exécution dure de 20 s à quelques minutes ; les essais passent par une file et s'exécutent un par un.
- Interface en français.
- Non décidé : authentification, multi-comptes, hébergement, tarification.

## Evidence on Hand

- Résultats réels des campagnes sur la boutique démo (`rapports/`) : 0 % avec pièges (bloqué par le CAPTCHA), 100 % sur le site corrigé, juge avec 3/3 preuves vérifiées.
- Aucun client, témoignage, chiffre de marché ou partenariat : ne rien inventer.

## Product Principles

1. **La preuve avant l'affirmation.** Chaque verdict montre d'où il vient : citations vérifiées, capture, vidéo.
2. **Du constat à la correction.** Chaque obstacle détecté s'accompagne d'une action concrète pour le site.
3. **Le coût est une donnée de premier plan.** Tokens et coût estimé sont visibles partout où l'on lance ou compare.
4. **Honnêteté des résultats.** Un échec, un doute ou une erreur technique est affiché comme tel, jamais arrondi en succès.
