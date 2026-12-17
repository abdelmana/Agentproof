"""Observation de la page (éléments interactifs, texte, capture) et exécution des actions."""
import re

# Numérote les éléments interactifs visibles (attribut data-ct-id) et décrit la page
# comme la voit un agent : rôle, nom accessible, position, recouvrement.
EXTRACT_JS = r"""
(maxText) => {
  const INTERACTIVE_ROLES = new Set(["button", "link", "checkbox", "radio", "tab", "menuitem", "option",
    "switch", "combobox", "textbox", "searchbox", "slider", "spinbutton", "gridcell", "listbox"]);
  const SEMANTIC_TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "OPTION"]);
  const vw = innerWidth, vh = innerHeight;
  const clean = (s, n) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const visible = (el, cs) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0;
  };
  const describe = (el) => {
    const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/)[0] : "";
    return el.tagName.toLowerCase() + cls;
  };

  document.querySelectorAll("[data-ct-id]").forEach((e) => e.removeAttribute("data-ct-id"));

  const candidates = new Set(document.querySelectorAll(
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [onclick], [tabindex], [contenteditable="true"], [role]'));
  const overlays = [];
  for (const el of document.body.querySelectorAll("*")) {
    const cs = getComputedStyle(el);
    if (cs.cursor === "pointer" && !(el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer")) candidates.add(el);
    if ((cs.position === "fixed" || cs.position === "sticky") && visible(el, cs)) {
      const r = el.getBoundingClientRect();
      const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      if (area > 0.5 * vw * vh) overlays.push(describe(el));
    }
  }

  const labelledBy = (el) => (el.getAttribute("aria-labelledby") || "").split(/\s+/)
    .map((id) => (document.getElementById(id) || {}).innerText || "").join(" ");
  const accessibleName = (el) => {
    const aria = clean(el.getAttribute("aria-label"), 80) || clean(labelledBy(el), 80);
    if (aria) return aria;
    if (el.labels && el.labels.length) {
      const t = clean([...el.labels].map((l) => l.innerText).join(" "), 80);
      if (t) return t;
    }
    const role = el.getAttribute("role");
    if (["A", "BUTTON", "SUMMARY", "OPTION"].includes(el.tagName) || INTERACTIVE_ROLES.has(role)) {
      const t = clean(el.innerText, 80) || clean([...el.querySelectorAll("img[alt]")].map((i) => i.alt).join(" "), 80);
      if (t) return t;
    }
    if (el.tagName === "IMG") return clean(el.alt, 80);
    return clean(el.title, 80) || clean(el.placeholder, 80);
  };

  const elements = [];
  let id = 0;
  for (const el of candidates) {
    const cs = getComputedStyle(el);
    if (!visible(el, cs)) continue;
    const role = el.getAttribute("role") || "";
    if (role && !INTERACTIVE_ROLES.has(role) && !SEMANTIC_TAGS.has(el.tagName) && cs.cursor !== "pointer") continue;
    let anc = el.parentElement, nested = false;
    while (anc) {
      if (candidates.has(anc) && ["A", "BUTTON", "LABEL", "SUMMARY"].includes(anc.tagName)) { nested = true; break; }
      anc = anc.parentElement;
    }
    if (nested) continue;

    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const inViewport = cx >= 0 && cy >= 0 && cx <= vw && cy <= vh;
    let covered = false;
    if (inViewport) {
      const hit = document.elementFromPoint(cx, cy);
      covered = !!hit && hit !== el && !el.contains(hit) && !hit.contains(el);
    }
    const isField = ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName);
    el.setAttribute("data-ct-id", String(id));
    elements.push({
      id,
      tag: el.tagName.toLowerCase(),
      descriptor: describe(el),
      type: el.tagName === "INPUT" ? (el.type || "text") : "",
      role,
      semantic: SEMANTIC_TAGS.has(el.tagName) || INTERACTIVE_ROLES.has(role),
      name: accessibleName(el),
      text: clean(el.innerText, 60),
      labelled: isField ? !!(clean(el.getAttribute("aria-label"), 1) || clean(labelledBy(el), 1) || (el.labels && el.labels.length)) : true,
      value: isField && el.type !== "password" ? clean(el.value, 60) : "",
      placeholder: clean(el.placeholder, 60),
      min: el.tagName === "INPUT" ? (el.min || "") : "",
      checked: el.type === "checkbox" || el.type === "radio" ? el.checked : null,
      options: el.tagName === "SELECT" ? [...el.options].slice(0, 15).map((o) => clean(o.text, 40)) : [],
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      inViewport, covered,
    });
    id++;
  }

  const text = (document.body.innerText || "").replace(/\n{2,}/g, "\n").slice(0, maxText);
  const captcha = /captcha|je ne suis pas un robot|vérification de sécurité|i'm not a robot/i.test(text)
    || !!document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]');
  return { elements, overlays, captcha, text };
}
"""


HIGHLIGHT_JS = """el => {
  const outline = el.style.outline, offset = el.style.outlineOffset;
  el.style.outline = "3px solid #e74c3c";
  el.style.outlineOffset = "2px";
  setTimeout(() => { el.style.outline = outline; el.style.outlineOffset = offset; }, 900);
}"""

END_CARD_JS = """([title, details, ok]) => {
  const card = document.createElement("div");
  card.style.cssText = "position:fixed;left:0;right:0;top:0;z-index:2147483647;padding:18px 28px;"
    + "font:16px/1.45 system-ui,sans-serif;color:#fff;background:" + (ok ? "#1e8449" : "#a93226") + ";box-shadow:0 4px 20px rgba(0,0,0,.3)";
  const strong = document.createElement("div");
  strong.style.cssText = "font-size:22px;font-weight:700;margin-bottom:4px";
  strong.textContent = (ok ? "✔ " : "✖ ") + title;
  const text = document.createElement("div");
  text.textContent = details;
  card.append(strong, text);
  document.body.appendChild(card);
}"""


# Surligne une citation du juge dans la page (comparaison sans tenir compte des espaces ni de la casse).
PROOF_JS = r"""(quote) => {
  const norm = (s) => s.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[«»“”]/g, '"');
  const q = norm(quote).replace(/\s+/g, " ").trim();
  if (q.length < 4) return false;
  const flatten = (gaps) => {
    let flat = "", map = [], space = true, node;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent) continue;
      const cs = getComputedStyle(parent);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const t = node.nodeValue;
      for (let i = 0; i < t.length; i++) {
        let ch = norm(t[i]);
        if (/\s/.test(ch)) { if (space) continue; ch = " "; space = true; } else space = false;
        flat += ch; map.push([node, i]);
      }
      if (gaps && !space && t.length) { flat += " "; map.push([node, t.length - 1]); space = true; }
    }
    return [flat, map];
  };
  for (const gaps of [true, false]) {
    const [flat, map] = flatten(gaps);
    const idx = flat.indexOf(q);
    if (idx < 0) continue;
    const [sn, so] = map[idx], [en, eo] = map[idx + q.length - 1];
    const range = document.createRange();
    range.setStart(sn, so);
    range.setEnd(en, Math.min(eo + 1, en.nodeValue.length));
    (sn.parentElement || document.body).scrollIntoView({ block: "center" });
    const layer = document.createElement("div");
    layer.id = "__ct_proof";
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646";
    for (const r of range.getClientRects()) {
      const m = document.createElement("div");
      m.style.cssText = `position:fixed;left:${r.left - 3}px;top:${r.top - 2}px;width:${r.width + 6}px;height:${r.height + 4}px;`
        + "background:rgba(255,214,0,.42);outline:2px solid #d9a400;border-radius:2px";
      layer.appendChild(m);
    }
    document.body.appendChild(layer);
    return true;
  }
  return false;
}"""


def capture_proof(page, quote, path, quality):
    """Capture la page avec la citation surlignée. Renvoie True si la citation a été retrouvée à l'écran."""
    try:
        if not page.evaluate(PROOF_JS, quote):
            return False
        page.wait_for_timeout(250)
        page.screenshot(path=str(path), type="jpeg", quality=quality)
        page.evaluate("() => document.getElementById('__ct_proof')?.remove()")
        return True
    except Exception:
        return False


def show_end_card(page, title, details, ok, seconds):
    """Affiche le verdict en haut de la page pour qu'il apparaisse à la fin de la vidéo."""
    if seconds <= 0:
        return
    try:
        page.evaluate(END_CARD_JS, [title, details[:400], ok])
        page.wait_for_timeout(seconds * 1000)
    except Exception:
        pass


def settle(page):
    """Laisse la page se stabiliser après une action ou une navigation."""
    try:
        page.wait_for_load_state("domcontentloaded", timeout=5000)
    except Exception:
        pass
    page.wait_for_timeout(400)


def observe(page, max_text, screenshot_quality):
    for attempt in range(3):
        try:
            data = page.evaluate(EXTRACT_JS, max_text)
            break
        except Exception:
            if attempt == 2:
                raise
            settle(page)
    shot = page.screenshot(type="jpeg", quality=screenshot_quality)
    return {"url": page.url, "title": page.title(), **data, "screenshot": shot}


def _describe(e):
    type_attr = f" type={e['type']}" if e["type"] else ""
    parts = [f"[{e['id']}] <{e['tag']}{type_attr}>"]
    if e["role"]:
        parts.append(f"role={e['role']}")
    if not e["semantic"]:
        parts.append("(cliquable, sans rôle)")
    parts.append(f'nom="{e["name"]}"')
    if e["text"] and e["text"] != e["name"]:
        parts.append(f'texte="{e["text"]}"')
    if e["type"] == "date":
        parts.append("(format AAAA-MM-JJ)")
    if e["min"]:
        parts.append(f"min={e['min']}")
    if e["value"]:
        parts.append(f'valeur="{e["value"]}"')
    if e["placeholder"] and e["placeholder"] != e["name"]:
        parts.append(f'indication="{e["placeholder"]}"')
    if e["checked"] is not None:
        parts.append("coché" if e["checked"] else "non coché")
    if e["options"]:
        parts.append("options=" + " | ".join(e["options"]))
    parts.append(f"pos=({e['x']},{e['y']}) taille={e['w']}x{e['h']}")
    if not e["inViewport"]:
        parts.append("[hors écran]")
    if e["covered"]:
        parts.append("[RECOUVERT par un autre élément]")
    return " ".join(parts)


def format_observation(obs):
    lines = [
        "=== OBSERVATION ===",
        f"URL : {obs['url']}",
        f"Titre : {obs['title']}",
        "",
        "Éléments interactifs :",
    ]
    lines += [_describe(e) for e in obs["elements"]] or ["(aucun)"]
    lines += ["", "Texte visible :", obs["text"]]
    return "\n".join(lines)


DETAIL_MARK = "\n[détail] "   # le portail affiche la suite dans un dépliant


def _element_name(snippet):
    tag = re.search(r"<(\w+)", snippet)
    cls = re.search(r'class="([^"]+)"', snippet)
    if not tag:
        return "un autre élément"
    return f"{tag.group(1)}.{cls.group(1).split()[0]}" if cls else tag.group(1)


def _short_error(exc):
    """Message en français pour l'agent et le portail, suivi du détail technique brut."""
    lines = [l.strip() for l in str(exc).splitlines() if l.strip()]
    first = lines[0] if lines else type(exc).__name__
    raw = " ".join(lines[:3])[:300]
    blocker = next((l for l in lines if "intercepts pointer events" in l), None)
    if blocker:
        message = f"Échec : un autre élément recouvre la cible et intercepte le clic ({_element_name(blocker)})."
    elif isinstance(exc, LookupError):
        return f"Échec : {first}."
    elif "Timeout" in first:
        message = "Échec : l'élément n'a pas répondu à temps (il est peut-être masqué, désactivé ou recouvert)."
    elif "Malformed value" in raw or "Cannot type" in raw:
        message = "Échec : la valeur saisie n'a pas le format attendu par ce champ."
    elif "not an <input>" in raw or "not an input" in raw:
        message = "Échec : cet élément n'est pas un champ de saisie."
    else:
        message = "Échec technique lors de l'action."
    return f"{message}{DETAIL_MARK}{raw}"


def execute(page, action, args, timeout_ms, highlight=True):
    """Exécute une action de l'agent. Renvoie (message, erreur?)."""
    def locate():
        loc = page.locator(f'[data-ct-id="{int(args["element"])}"]')
        if loc.count() == 0:
            raise LookupError(f"élément [{args['element']}] introuvable (la page a peut-être changé)")
        loc = loc.first
        # Amène l'élément à l'écran (et le signale) pour que la vidéo montre l'action.
        loc.scroll_into_view_if_needed(timeout=timeout_ms)
        if highlight:
            loc.evaluate(HIGHLIGHT_JS)
            page.wait_for_timeout(350)
        return loc

    try:
        if action == "cliquer":
            locate().click(timeout=timeout_ms)
            message = "Clic effectué."
        elif action == "saisir":
            loc = locate()
            loc.fill(str(args.get("texte", "")), timeout=timeout_ms)
            if args.get("valider"):
                loc.press("Enter", timeout=timeout_ms)
            message = "Texte saisi."
        elif action == "choisir_option":
            loc = locate()
            try:
                loc.select_option(label=str(args["option"]), timeout=timeout_ms)
            except Exception:
                loc.select_option(value=str(args["option"]), timeout=timeout_ms)
            message = "Option choisie."
        elif action == "defiler":
            page.mouse.wheel(0, -600 if args.get("direction") == "haut" else 600)
            message = "Page défilée."
        elif action == "attendre":
            page.wait_for_timeout(min(float(args.get("secondes", 1)), 5) * 1000)
            message = "Attente terminée."
        elif action == "page_precedente":
            page.go_back(timeout=timeout_ms * 3)
            message = "Retour à la page précédente."
        else:
            return f"Action inconnue : {action}", True
    except Exception as exc:
        settle(page)
        return _short_error(exc), True
    settle(page)
    return message, False


def page_text(page, max_chars):
    try:
        return (page.evaluate("() => document.body.innerText") or "")[:max_chars]
    except Exception:
        return ""


def check_success(page, task, text):
    """Vérifie les critères fixes de la tâche sur la page finale. Renvoie (None, {}) s'il n'y en a pas."""
    if not task["success_url_contains"] and not task["success_text_contains"]:
        return None, {}
    missing = [t for t in task["success_text_contains"] if t.strip().lower() not in text.lower()]
    url_ok = task["success_url_contains"].lower() in page.url.lower()
    return url_ok and not missing, {"url_ok": url_ok, "textes_manquants": missing}
