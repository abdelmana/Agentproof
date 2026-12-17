"""Rapport HTML autonome (+ résultats JSON) d'une campagne de crash-test."""
import json
from html import escape

from . import audit

MOTIFS = {
    "captcha": "CAPTCHA",
    "element_introuvable": "élément introuvable",
    "page_bloquee": "page bloquée",
    "information_manquante": "information manquante",
    "autre": "autre",
}


def verdict(run):
    """Verdict lisible : décidé par le juge (preuves vérifiées) ou les critères, jamais par l'agent seul."""
    if run.get("error"):
        return "erreur", "Erreur technique"
    if run["success"]:
        return "ok", "Réussi"
    if (run.get("judge") or {}).get("verdict") == "incertain":
        return "warn", "À vérifier : preuves insuffisantes"
    if run.get("verdict_par") == "criteres" and run.get("criteres_ok") is None:
        return "warn", "Non évalué (juge indisponible, aucun critère fixe)"
    fin = run["outcome"]["fin"]
    if fin == "terminer":
        return "faux", "Fausse réussite (l'agent croyait avoir fini)"
    if fin == "abandonner":
        return "ko", f"Bloqué : {MOTIFS.get(run['outcome']['motif'], run['outcome']['motif'])}"
    return "ko", "Limite d'étapes atteinte"


MOTIF_CODES = {"captcha": "captcha", "element_introuvable": "element", "page_bloquee": "page",
               "information_manquante": "info", "autre": "autre"}


def verdict_code(run):
    """Code stable du verdict, pour les filtres et les tableaux de bord."""
    if run.get("cancelled"):
        return "annule"
    if run.get("error"):
        return "erreur_technique"
    if run["success"]:
        return "reussi"
    if (run.get("judge") or {}).get("verdict") == "incertain":
        return "a_verifier"
    if run.get("verdict_par") == "criteres" and run.get("criteres_ok") is None:
        return "a_verifier"
    fin = run["outcome"]["fin"]
    if fin == "terminer":
        return "fausse_reussite"
    if fin == "abandonner":
        return "bloque_" + MOTIF_CODES.get(run["outcome"]["motif"], "autre")
    return "limite_etapes"


def _price(usage, prices):
    return (usage["input"] * prices["price_input_per_mtok"] + usage["output"] * prices["price_output_per_mtok"]) / 1e6


def _cost(run, agent, judge_cfg):
    judge_usage = (run.get("judge") or {}).get("usage", {"input": 0, "output": 0})
    return _price(run["usage"], agent) + _price(judge_usage, judge_cfg)


def summarize(cfg, runs):
    groups = []
    for task in cfg["tasks"]:
        for agent in cfg["agents"]:
            rs = [r for r in runs if r["task"] == task["name"] and r["agent"] == agent["name"]]
            if not rs:
                continue
            ok = sum(1 for r in rs if r["success"])
            groups.append({
                "task": task["name"], "agent": agent["name"], "model_id": agent["model_id"],
                "runs": len(rs), "ok": ok, "rate": round(100 * ok / len(rs)),
                "steps": round(sum(len(r["steps"]) for r in rs) / len(rs), 1),
                "tokens": sum(r["usage"]["input"] + r["usage"]["output"] for r in rs),
                "cost": round(sum(_cost(r, agent, cfg["judge"]) for r in rs), 3),
                "duration": round(sum(r["duration"] for r in rs) / len(rs), 1),
            })
    return groups


def _rate_class(rate):
    return "ok" if rate >= 80 else ("warn" if rate >= 40 else "ko")


def _params(params):
    return ", ".join(f"{k}={json.dumps(v, ensure_ascii=False)}" for k, v in params.items())


CSS = """
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,"Segoe UI",sans-serif;color:#1d2330;background:#f4f5f9}
header{background:#141824;color:#fff;padding:28px 40px}header h1{margin:0 0 4px;font-size:26px}header p{margin:0;color:#aab1c4}
main{max-width:1180px;margin:0 auto;padding:28px 40px}h2{margin:36px 0 12px;font-size:20px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}
.card{background:#fff;border:1px solid #e1e4ec;border-radius:12px;padding:18px}
.card .rate{font-size:44px;font-weight:800;line-height:1.1}.card .who{font-weight:700}.card .meta{color:#6b7385;font-size:13px}
.ok{color:#1e8449}.warn{color:#b9770e}.ko,.faux,.erreur{color:#c0392b}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e1e4ec;border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid #eef0f5;vertical-align:top}th{background:#f8f9fc;font-size:13px;color:#4a5165}
.sev{font-weight:700;font-size:12px;text-transform:uppercase;padding:2px 8px;border-radius:999px}
.sev-bloquant{background:#fde2e0;color:#a93226}.sev-élevé{background:#fdebd0;color:#9c640c}.sev-moyen{background:#eaf0fb;color:#2e4a86}
details{background:#fff;border:1px solid #e1e4ec;border-radius:12px;margin-bottom:12px}
summary{cursor:pointer;padding:14px 18px;font-weight:600}details[open] summary{border-bottom:1px solid #eef0f5}
.run{padding:16px 18px}.run video{max-width:100%;border-radius:8px;border:1px solid #e1e4ec}
.thumb{width:150px;border-radius:6px;border:1px solid #e1e4ec}.err td{background:#fff6f5}
.traps span{display:inline-block;margin:0 6px 6px 0;padding:3px 10px;border-radius:999px;font-size:13px;background:#2a3042}
code{background:#eef0f5;padding:1px 5px;border-radius:4px;font-size:13px}.muted{color:#6b7385}
.judge{background:#f8f9fc;border:1px solid #e1e4ec;border-radius:10px;padding:14px 18px;margin-bottom:14px}
.judge p{margin:4px 0}.proofs{margin:8px 0;padding-left:20px}.proofs li{margin-bottom:8px}
.proofs q{font-style:italic;background:#fffbe6;padding:0 4px}.proof-shot{width:380px;border-radius:8px;border:1px solid #e1e4ec}
"""


def _judge_html(r):
    j = r["judge"]
    label = {"reussi": "Réussi", "echec": "Échec", "incertain": "Incertain"}.get(j["verdict"], j["verdict"])
    cls = {"reussi": "ok", "echec": "ko"}.get(j["verdict"], "warn")
    out = [f"<div class='judge'><p><strong>Verdict du juge IA</strong> <span class='muted'>({escape(j['model_id'])})</span> : "
           f"<strong class='{cls}'>{label}</strong> · confiance {j['confiance']} %</p>"]
    if j["objectif_final"]:
        out.append(f"<p class='muted'>Objectif attendu : {escape(j['objectif_final'])}</p>")
    out.append(f"<p>{escape(j['raisonnement'])}</p>")
    if j["note"]:
        out.append(f"<p class='warn'>{escape(j['note'])}</p>")
    if j["preuves"]:
        out.append("<ul class='proofs'>")
        for p in j["preuves"]:
            mark = ("<span class='ok'>✔ vérifiée</span>" + (f" dans {escape(p['trouvee_dans'])}" if p["trouvee_dans"] else "")) \
                if p["verifiee"] else "<span class='ko'>✘ introuvable dans les pages (rejetée)</span>"
            out.append(f"<li><q>{escape(p['citation'])}</q> <span class='muted'>— source {escape(str(p['source']))}</span><br>"
                       f"{escape(p['ce_que_ca_prouve'])} · {mark}</li>")
        out.append("</ul>")
    if r.get("final_capture"):
        img = f"{escape(r['dir'])}/{escape(r['final_capture'])}"
        out.append(f"<p class='muted'>Capture de la page finale examinée par le juge :</p>"
                   f"<a href='{img}' target='_blank'><img class='proof-shot' src='{img}' alt='page finale'></a>")
    out.append("</div>")
    return "".join(out)


def write(cfg, runs, out_dir, started_at):
    groups = summarize(cfg, runs)
    all_issues = {}
    for r in runs:
        audit.merge(all_issues, r["issues"])
    issues = audit.sorted_issues(all_issues)

    serializable = [{k: v for k, v in r.items() if k not in ("issues", "pages")} | {"issues": list(r["issues"].values())}
                    for r in runs]
    (out_dir / "resultats.json").write_text(json.dumps(
        {"date": started_at, "synthese": groups, "diagnostic": issues, "essais": serializable},
        ensure_ascii=False, indent=2), encoding="utf-8")

    h = []
    traps = cfg["demo_site"]["traps"] if cfg["demo_site"]["enabled"] else {}
    trap_html = "".join(f"<span>{'🔴' if on else '⚪'} {escape(name)}</span>" for name, on in traps.items())
    h.append(f"""<header><h1>Crash-test d'agents IA — rapport</h1>
<p>{escape(started_at)} · {len(runs)} essai(s) · {len(cfg['agents'])} agent(s) · {len(cfg['tasks'])} tâche(s)</p>
{f'<p class="traps" style="margin-top:12px">Pièges du site démo : {trap_html}</p>' if trap_html else ''}</header><main>""")

    h.append("<h2>Score de réussite</h2><div class='cards'>")
    for g in groups:
        cost = f" · coût estimé {g['cost']:.3f} $" if g["cost"] else ""
        tokens = f"{g['tokens']:,}".replace(",", " ")
        h.append(f"""<div class="card"><div class="rate {_rate_class(g['rate'])}">{g['rate']} %</div>
<div class="who">{escape(g['agent'])}</div><div>{escape(g['task'])}</div>
<div class="meta">{g['ok']}/{g['runs']} réussi(s) · {g['steps']} étapes en moyenne · {g['duration']} s<br>
{tokens} tokens{cost}</div></div>""")
    h.append("</div>")

    h.append("<h2>Ce qui gêne les agents sur ce site</h2>")
    if issues:
        h.append("<table><tr><th>Gravité</th><th>Page</th><th>Problème</th><th>Élément</th><th>Nb</th><th>Comment corriger</th></tr>")
        for i in issues:
            sample = f"<br><span class='muted'>ex. « {escape(i['exemple'])} »</span>" if i["exemple"] else ""
            h.append(f"""<tr><td><span class="sev sev-{i['gravite']}">{i['gravite']}</span></td><td><code>{escape(i['page'])}</code></td>
<td>{escape(i['probleme'])}</td><td><code>{escape(i['element'])}</code>{sample}</td><td>{i['occurrences']}</td><td>{escape(i['conseil'])}</td></tr>""")
        h.append("</table>")
    else:
        h.append("<p>Aucun problème détecté sur les pages visitées.</p>")

    h.append("<h2>Détail des essais</h2>")
    for r in runs:
        cls, label = verdict(r)
        h.append(f"<details><summary><span class='{cls}'>● {escape(label)}</span> — {escape(r['agent'])} · "
                 f"{escape(r['task'])} · essai {r['attempt']} · {len(r['steps'])} étapes · {r['duration']} s</summary><div class='run'>")
        if r.get("error"):
            h.append(f"<p class='ko'>{escape(r['error'])}</p>")
        if r["outcome"]["details"]:
            h.append(f"<p><strong>Dernier message de l'agent (non fiable seul) :</strong> {escape(r['outcome']['details'])}</p>")
        if r.get("judge"):
            h.append(_judge_html(r))
        check = r["check"]
        if check:
            missing = ", ".join(f"« {escape(t)} »" for t in check.get("textes_manquants", []))
            state = "respectés" if r.get("criteres_ok") else "non respectés"
            h.append(f"<p class='muted'>Critères fixes de la tâche : {state} · URL attendue "
                     f"{'trouvée' if check.get('url_ok') else 'non atteinte'}"
                     f"{' · textes manquants : ' + missing if missing else ''} · page finale <code>{escape(r['final_url'])}</code></p>")
        if r.get("desaccord"):
            h.append("<p class='warn'><strong>⚠ Désaccord entre le juge et les critères fixes</strong> : "
                     "vérifiez la vidéo. Les critères sont peut-être mal écrits pour ce site.</p>")
        if r.get("video"):
            h.append(f"<video controls preload='metadata' src='{escape(r['dir'])}/{escape(r['video'])}'></video>")
        h.append("<table><tr><th>#</th><th>Capture</th><th>Action</th><th>Raison donnée par l'agent</th><th>Résultat</th></tr>")
        for s in r["steps"]:
            img = f"{escape(r['dir'])}/{escape(s['capture'])}"
            h.append(f"""<tr class="{'err' if s.get('erreur') else ''}"><td>{s['n']}</td>
<td><a href="{img}" target="_blank"><img class="thumb" src="{img}" loading="lazy" alt="capture étape {s['n']}"></a></td>
<td><strong>{escape(s['action'])}</strong><br><span class="muted">{escape(_params(s['params']))}</span></td>
<td>{escape(s['raison'])}</td><td class="{'ko' if s.get('erreur') else ''}">{escape(s.get('resultat', ''))}</td></tr>""")
        h.append("</table></div></details>")

    h.append("</main>")
    html = f"<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>Crash-test d'agents — {escape(started_at)}</title><style>{CSS}</style></head><body>{''.join(h)}</body></html>"
    path = out_dir / "rapport.html"
    path.write_text(html, encoding="utf-8")
    return path, groups
