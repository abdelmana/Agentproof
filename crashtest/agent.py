"""Browsing agent: a model (any provider, see providers.py) drives the browser through tools."""
import time

from . import audit, browser

SYSTEM_PROMPT = """You are an AI agent browsing a website to complete a task on behalf of a user.
At each step you receive the URL, the numbered list of interactive elements, the visible text and sometimes a screenshot.
Rules:
- Use exactly one tool per reply, referring to elements by their number [n].
- Numbers change with every observation: always use the ones from the latest observation.
- If an action fails, read the error message and try something else (close a window that is in the way, scroll, etc.).
- Never solve a CAPTCHA or an anti-bot check: give up with the cause "captcha".
- Only use the data provided in the task; never make up personal information.
- When the task is fully completed, call "finish"."""

_REASON = {"type": "string", "description": "Why you are taking this action, in one short sentence."}
_ELEMENT = {"type": "integer", "description": "Number [n] of the element in the latest observation."}


def _tool(name, description, properties, required):
    """Provider-neutral tool; each provider translates it into its own format."""
    return {"name": name, "description": description,
            "schema": {"type": "object", "properties": {"reason": _REASON, **properties}, "required": ["reason", *required]}}


TOOLS = [
    _tool("click", "Click an element.", {"element": _ELEMENT}, ["element"]),
    _tool("type", "Replace the content of a field with a text.", {
        "element": _ELEMENT,
        "text": {"type": "string"},
        "submit": {"type": "boolean", "description": "Press Enter after typing."},
    }, ["element", "text"]),
    _tool("select_option", "Pick an option in a <select> drop-down list.",
          {"element": _ELEMENT, "option": {"type": "string"}}, ["element", "option"]),
    _tool("scroll", "Scroll the page.", {"direction": {"type": "string", "enum": ["down", "up"]}}, ["direction"]),
    _tool("wait", "Wait for the page to change.", {"seconds": {"type": "number"}}, []),
    _tool("go_back", "Go back to the previous page.", {}, []),
    _tool("finish", "The task is fully completed.", {"summary": {"type": "string"}}, ["summary"]),
    _tool("give_up", "The task cannot be completed.", {
        "cause": {"type": "string", "enum": ["captcha", "element_not_found", "page_blocked", "missing_information", "other"]},
        "details": {"type": "string"},
    }, ["cause", "details"]),
]
# Terminal tools -> internal outcome "fin" code. The legacy French names are still accepted.
TERMINAL = {"finish": "terminer", "give_up": "abandonner", "terminer": "terminer", "abandonner": "abandonner"}
# give_up cause -> internal outcome motif code (legacy French motifs map to themselves).
CAUSES = {"captcha": "captcha", "element_not_found": "element_introuvable", "page_blocked": "page_bloquee",
          "missing_information": "information_manquante", "other": "autre",
          "element_introuvable": "element_introuvable", "page_bloquee": "page_bloquee",
          "information_manquante": "information_manquante", "autre": "autre"}


class Cancelled(Exception):
    """Run interrupted at the user's request."""


def _compact_history(messages):
    """Drops old screenshots and shortens old observations to keep the cost down."""
    for msg in messages:
        if msg["role"] != "user":
            continue
        for i, block in enumerate(msg["content"]):
            if "image" in block:
                msg["content"][i] = {"text": "[previous screenshot omitted]"}
            elif "text" in block and block["text"].startswith(browser.OBSERVATION_MARK):
                url_line = block["text"].splitlines()[1]
                msg["content"][i] = {"text": f"=== OBSERVATION (old) === {url_line}"}


def terminal_outcome(name, args):
    """Internal outcome of a terminal tool call (finish / give_up, or their legacy French names)."""
    cause = str(args.get("cause") or args.get("motif") or "")
    return {"fin": TERMINAL[name], "motif": CAUSES.get(cause, "autre") if cause else "",
            "details": args.get("details") or args.get("summary") or args.get("resume", "")}


def run_task(provider, agent_cfg, run_cfg, report_cfg, page, task, run_dir, log=print, on_step=None, should_stop=None):
    """Has the agent carry out a task. Returns the raw result of the run.

    on_step(step, usage) is called after each step (live tracking); should_stop() allows cancelling.
    Each step carries "t": its start in seconds since the page was opened (= position in the video).
    """
    def record(step):
        step["t"] = t_step
        steps.append(step)
        if on_step:
            on_step(step, dict(usage))

    started = time.time()
    steps, issues, pages = [], {}, []
    usage = {"input": 0, "output": 0}
    outcome = {"fin": "max_etapes", "motif": "", "details": ""}
    messages, pending = [], []

    page.goto(task["start_url"])
    browser.settle(page)

    for n in range(1, int(task.get("max_steps") or run_cfg["max_steps"]) + 1):
        if should_stop and should_stop():
            raise Cancelled()
        t_step = round(time.time() - started, 2)
        obs = browser.observe(page, run_cfg["max_page_text"], report_cfg["screenshot_quality"])
        shot_name = f"etape-{n:02d}.jpg"
        (run_dir / shot_name).write_bytes(obs["screenshot"])
        audit.collect(issues, obs)
        pages.append({"etape": n, "url": obs["url"], "text": obs["text"]})

        content = list(pending)
        if n == 1:
            content.append({"text": f"TASK:\n{task['instruction']}"})
        content.append({"text": browser.format_observation(obs)})
        if agent_cfg["screenshot"]:
            content.append({"image": {"format": "jpeg", "source": {"bytes": obs["screenshot"]}}})
        if not provider.append_only:
            _compact_history(messages)
        messages.append({"role": "user", "content": content})

        t0 = time.time()
        result = provider.chat(agent_cfg["model_id"], SYSTEM_PROMPT, messages, TOOLS, agent_cfg["max_tokens"])
        usage["input"] += result.usage["input"]
        usage["output"] += result.usage["output"]
        messages.append(result.assistant)

        tool_uses = result.tool_calls
        if not tool_uses and result.stop == "refusal":
            outcome = {"fin": "abandonner", "motif": "autre",
                       "details": "The model refused to continue (provider safety refusal)."}
            record({"n": n, "url": obs["url"], "action": "give_up", "params": {"cause": "other"}, "raison": "",
                    "resultat": outcome["details"], "erreur": True, "capture": shot_name,
                    "duree": round(time.time() - t0, 1)})
            break
        if not tool_uses:
            pending = [{"text": "Reply using exactly one tool."}]
            record({"n": n, "url": obs["url"], "action": "(none)", "params": {}, "raison": "",
                    "resultat": "The model did not pick a tool.", "erreur": True, "capture": shot_name,
                    "duree": round(time.time() - t0, 1)})
            continue

        call = tool_uses[0]
        args = dict(call.input)
        reason = str(args.pop("reason", "") or args.pop("raison", "") or "")
        args.pop("raison", None)
        step = {"n": n, "url": obs["url"], "action": call.name, "params": args, "raison": reason,
                "capture": shot_name}

        if call.name in TERMINAL:
            outcome = terminal_outcome(call.name, args)
            step.update(resultat=outcome["details"], erreur=False, duree=round(time.time() - t0, 1))
            record(step)
            log(f"    step {n:2d}: {call.name} — {outcome['details'][:90]}")
            break

        outcome_text, error = browser.execute(page, call.name, args, run_cfg["action_timeout_ms"],
                                              highlight=report_cfg["highlight_actions"])
        step.update(resultat=outcome_text, erreur=error, duree=round(time.time() - t0, 1))
        record(step)
        target = f" [{args['element']}]" if "element" in args else ""
        log(f"    step {n:2d}: {call.name}{target} — {reason[:80]}{'  ⚠ ' + outcome_text[:80] if error else ''}")

        pending = [{"toolResult": {"toolUseId": call.id, "content": [{"text": outcome_text}],
                                   "status": "error" if error else "success"}}]
        pending += [{"toolResult": {"toolUseId": extra.id,
                                    "content": [{"text": "Ignored: only one action per turn."}],
                                    "status": "error"}} for extra in tool_uses[1:]]

    final_shot = "final.jpg"
    page.screenshot(path=str(run_dir / final_shot), type="jpeg", quality=report_cfg["screenshot_quality"])
    final_text = browser.page_text(page, run_cfg["max_page_text"] * 2)
    success, check = browser.check_success(page, task, final_text)
    return {
        "steps": steps,
        "issues": issues,
        "pages": pages,
        "final_text": final_text,
        "usage": usage,
        "outcome": outcome,
        "success": success,
        "check": check,
        "final_url": page.url,
        "final_capture": final_shot,
        "duration": round(time.time() - started, 1),
    }
