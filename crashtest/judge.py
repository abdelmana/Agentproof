"""Independent AI judge: decides whether the task was completed, quoting proofs that are checked automatically."""
import re
import unicodedata

SYSTEM_PROMPT = """You are an independent judge. You check whether an AI agent really completed a task on a website.
Do not take the agent's word for it: its final message may be wrong. Rely only on the evidence provided:
the text of the visited pages, the final screenshot and the result of each action.

Possible verdicts:
- "success": clear proof shows that the FINAL goal of the task is reached (e.g. a confirmation message,
  an account created, an order placed). Merely filling in a form is not enough.
- "failure": the evidence shows that the goal is not reached (agent gave up, error displayed, step not submitted).
- "uncertain": the evidence does not allow a decision.

Each proof is an EXACT quote, copied word for word from one of the page texts provided, with its source
(e.g. "P3" or "FINAL"). Quotes are checked automatically: an inexact quote is rejected.
Also quote proofs of failure (error message, CAPTCHA, missing field) when there are any.
Answer only by calling the "submit_verdict" tool."""

TOOL_NAME = "submit_verdict"
FINAL_ID = "FINALE"        # internal id of the final page (stored in found_in; the frontend checks it)
FINAL_SHOWN = "FINAL"      # what the model sees and cites

# Proofs as flat fields (proof_1_..., proof_2_...): nested lists of objects
# are rendered poorly by some models through Converse.
MAX_PROOFS = 3
_PROOF_FIELDS = {}
for _i in range(1, MAX_PROOFS + 1):
    _PROOF_FIELDS |= {
        f"proof_{_i}_source": {"type": "string", "description": f"Page of the proof: P1, P2... or {FINAL_SHOWN}."},
        f"proof_{_i}_quote": {"type": "string", "description": "Text copied word for word from that page."},
        f"proof_{_i}_explanation": {"type": "string", "description": "What this quote proves."},
    }

VERDICT_TOOL = {
    "name": TOOL_NAME,
    "description": f"Submit the verdict on whether the task was completed, with 1 to {MAX_PROOFS} proofs.",
    "schema": {
        "type": "object",
        "properties": {
            "final_goal": {"type": "string", "description": "What must be visible if the task is really completed."},
            "verdict": {"type": "string", "enum": ["success", "failure", "uncertain"]},
            "confidence": {"type": "integer", "description": "Confidence from 0 to 100."},
            "reasoning": {"type": "string", "description": "Short explanation (3 sentences max)."},
            **_PROOF_FIELDS,
        },
        "required": ["final_goal", "verdict", "confidence", "reasoning",
                     "proof_1_source", "proof_1_quote", "proof_1_explanation"],
    },
}

# Model verdict -> internal verdict code (legacy French values are accepted as-is).
VERDICTS = {"success": "reussi", "failure": "echec", "uncertain": "incertain",
            "reussi": "reussi", "echec": "echec", "incertain": "incertain"}
LABELS = {"reussi": "Success", "echec": "Failure", "incertain": "Uncertain"}


def _norm(text):
    text = unicodedata.normalize("NFKC", text or "").lower()
    text = re.sub(r"[’‘`´]", "'", text)
    text = re.sub(r"[«»“”]", '"', text)
    return re.sub(r"\s+", " ", text).strip()


def _sources(run):
    """Pages seen during the run, numbered P1, P2... (without duplicates), plus the final page."""
    sources, seen = {}, set()
    for page in run["pages"]:
        key = (page["url"], page["text"])
        if key in seen:
            continue
        seen.add(key)
        sources[f"P{len(sources) + 1}"] = page
    sources[FINAL_ID] = {"etape": "fin", "url": run["final_url"], "text": run["final_text"]}
    return sources


def _shown(sid):
    return FINAL_SHOWN if sid == FINAL_ID else sid


def _journal(run):
    lines = []
    for s in run["steps"]:
        params = ", ".join(f"{k}={v!r}" for k, v in s["params"].items())
        lines.append(f"step {s['n']}: {s['action']}({params}) -> {s.get('resultat', '')}")
    return "\n".join(lines) or "(no action)"


ENDINGS = {"terminer": "finish", "abandonner": "give_up", "max_etapes": "step limit reached", "erreur": "error"}
MOTIFS = {"captcha": "captcha", "element_introuvable": "element_not_found", "page_bloquee": "page_blocked",
          "information_manquante": "missing_information", "autre": "other"}


def _prompt(task, run, sources, page_excerpt):
    fin, motif = run["outcome"]["fin"], run["outcome"].get("motif", "")
    parts = [
        f"TASK GIVEN TO THE AGENT:\n{task['instruction']}",
        f"\nACTION LOG:\n{_journal(run)}",
        f"\nEND OF THE RUN: {ENDINGS.get(fin, fin)} {MOTIFS.get(motif, motif)}".rstrip(),
        f"Agent's final message (unreliable): {run['outcome'].get('details', '')}",
        "\nTEXTS OF THE VISITED PAGES:",
    ]
    for sid, page in sources.items():
        limit = None if sid == FINAL_ID else page_excerpt
        step = "end" if page["etape"] == "fin" else page["etape"]
        parts.append(f"\n[{_shown(sid)}] step {step} — {page['url']}\n{page['text'][:limit]}")
    parts.append(f"\nThe attached screenshot shows the {FINAL_SHOWN} page.")
    return "\n".join(parts)


def _proofs(answer):
    proofs = []
    for i in range(1, MAX_PROOFS + 1):
        quote = str(answer.get(f"proof_{i}_quote") or answer.get(f"preuve_{i}_citation") or "").strip()
        if quote:
            proofs.append({"source": str(answer.get(f"proof_{i}_source") or answer.get(f"preuve_{i}_source") or ""),
                           "citation": quote,
                           "ce_que_ca_prouve": str(answer.get(f"proof_{i}_explanation")
                                                   or answer.get(f"preuve_{i}_explication") or "")})
    return proofs


def _verify(proofs, sources):
    """Marks each proof as verified if the quote really appears in the cited page (or another one)."""
    texts = {sid: _norm(p["text"]) for sid, p in sources.items()}
    checked = []
    for proof in proofs:
        quote = _norm(proof.get("citation", ""))
        source = str(proof.get("source", "")).strip().upper()
        if source in (FINAL_SHOWN, FINAL_ID):
            source = FINAL_ID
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
    """Asks the judge for its verdict and checks its proofs. Returns a dict ready for the report."""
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
        answer = next((c.input for c in result.tool_calls if c.name in (TOOL_NAME, "rendre_verdict")), None)
        if answer:
            break
        messages += [result.assistant, {"role": "user", "content": [{"text": f"Call the {TOOL_NAME} tool."}]}]

    if not answer:
        return {"verdict": "incertain", "verdict_modele": "", "confiance": 0, "objectif_final": "",
                "raisonnement": "The judge did not return a verdict.", "preuves": [], "usage": usage,
                "model_id": judge_cfg["model_id"], "note": ""}

    proofs = _verify(_proofs(answer), sources)
    raw_verdict = str(answer.get("verdict", "")).strip().lower()
    verdict = VERDICTS.get(raw_verdict, "incertain")
    try:
        confidence = max(0, min(100, int(answer.get("confidence", answer.get("confiance", 0)))))
    except (TypeError, ValueError):
        confidence = 0
    note = ""
    if verdict == "reussi" and not any(p["verifiee"] for p in proofs):
        verdict, note = "incertain", "No proof of success could be found in the pages: verdict downgraded to \"uncertain\"."
    elif verdict == "reussi" and confidence < judge_cfg["min_confidence"]:
        verdict, note = "incertain", f"Confidence {confidence}% is below the {judge_cfg['min_confidence']}% threshold."
    return {
        "verdict": verdict,
        "verdict_modele": answer.get("verdict", ""),
        "confiance": confidence,
        "objectif_final": answer.get("final_goal") or answer.get("objectif_final", ""),
        "raisonnement": answer.get("reasoning") or answer.get("raisonnement", ""),
        "preuves": proofs,
        "note": note,
        "usage": usage,
        "model_id": judge_cfg["model_id"],
    }
