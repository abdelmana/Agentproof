<div align="center">

# Agentproof

**Is your website agent-proof?** Send real AI agents to do real tasks on your website — and get a verdict backed by verified proof.**

[![CI](https://github.com/abdelmana/Agentproof/actions/workflows/ci.yml/badge.svg)](https://github.com/abdelmana/Agentproof/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.12%2B-0d0d0d)
![Providers](https://img.shields.io/badge/models-Anthropic%20%C2%B7%20OpenAI%20%C2%B7%20Bedrock%20%C2%B7%20any%20OpenAI--compatible-0d0d0d)
[![License: FSL-1.1-ALv2](https://img.shields.io/badge/license-FSL--1.1--ALv2-0d0d0d)](LICENSE.md)

<img src="docs/images/proof.png" alt="The proof page: verdict, cause, video with step scrubber, and the judge's verified exhibits" width="900">

https://github.com/user-attachments/assets/eccf9442-de4a-4423-bf17-8700e607c600

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/abdelmana/Agentproof)


</div>

---

AI agents are becoming website users. They book, buy, sign up and search on behalf of people — and many sites
silently break them: cookie walls that swallow clicks, icon buttons with no accessible name, hand-made date pickers,
CAPTCHAs. Static "agent-readiness" checkers look for files and standards. **Agentproof runs the actual task.**

| | Static checkers | **Agentproof** |
|---|---|---|
| What is tested | `robots.txt`, `llms.txt`, markup conventions | **A real agent completing a real task** (checkout, sign-up, search…) |
| Evidence | A checklist | **Video, a screenshot per step, the agent's reasoning, quoted proof** |
| Who decides "success" | A rule | **An independent judge model whose quotes are verified against the pages actually visited** |
| Output | Pass / fail per check | **Agent-readiness score, blockers ranked by severity, and how to fix each one** |
| Models | — | **Any**: Claude, GPT, Llama, Mistral, Nova, Gemini, local models |

## How it works

```mermaid
flowchart LR
    T["Task<br/><i>« Buy the Pro headset,<br/>delivery on the 15th »</i>"] --> A
    subgraph A["Agent loop (Playwright)"]
      direction TB
      O["Observe page:<br/>elements · text · screenshot"] --> M["Model picks one tool:<br/>click · type · select · scroll · finish · give up"]
      M --> X["Execute in a real browser"] --> O
    end
    A --> J["Independent judge<br/>verdict + up to 3 quotes"]
    J --> V{"Each quote found in<br/>a visited page?"}
    V -- yes --> P["Verified exhibit"]
    V -- no --> R["Rejected — a success<br/>without proof becomes<br/>« needs review »"]
    A --> D["Diagnostics<br/>blockers + fixes"]
```

1. **An agent drives a real browser.** At each step it receives the numbered interactive elements (with accessible
   names, roles, positions, whether they are covered) and, in vision mode, a screenshot. It answers with exactly one tool call.
2. **Everything is recorded.** Video, one screenshot per step, the agent's stated reason for each action, the result.
3. **A second model judges.** It must cite up to three exhibits *word for word*. Each quote is searched in the text
   of the pages the agent really saw. A rejected quote is shown struck through; a "success" with no verified exhibit is
   downgraded to *needs review*. The agent's own final message is never taken at face value — that is how
   **false successes** (the agent believes it finished, it did not) are caught.
4. **Diagnostics turn failures into fixes.** CAPTCHAs, full-screen overlays, unnamed controls, unlabeled fields and
   non-semantic clickables are ranked by severity, each with a concrete fix.

**The signature interaction:** click an exhibit and the video seeks to the step it came from, while the screenshot
of that page appears with the quoted sentence highlighted in yellow — highlighted *in the live page* at judging time.

## What the portal gives you

| | |
|---|---|
| **Today** | the run in progress (live step counter), latest verdicts, 7-day figures, regression alerts |
| **Sites & tasks** | add a site, pick from 10 task templates, test data, safety level, agents, preview of the exact prompt |
| **Proof page** | verdict, probable cause, video + step scrubber, judge exhibits, step-by-step log, diagnostics, cost |
| **Analytics** | success rate per agent with sample size and 90 % Wilson interval, verdict mix, blockers, per-site score, cost vs budget |
| **Compare** | agents head-to-head on the same task, side-by-side replay; the same task before / after a fix |
| **Schedules** | cron with presets, plain-language description, next runs, monthly cost estimate, automatic pauses |
| **Agents** | any provider and model, vision or text-only perception, connection test |

Keyboard: **N** launches a run, **P** toggles *presentation mode* (hides costs and IDs, masks e-mails and passwords,
blurs third-party captures) for demos.

<table>
<tr>
<td width="50%"><img src="docs/images/before-after.png" alt="Same task before and after fixing the site"></td>
<td width="50%"><img src="docs/images/diagnostics.png" alt="Blockers found on the pages, ranked by severity, each with a fix"></td>
</tr>
<tr>
<td><sub>Before / after: same task, same frame — blocked by a CAPTCHA vs. order confirmed.</sub></td>
<td><sub>Diagnostics: every blocker the agents met, ranked by severity, with the fix.</sub></td>
</tr>
</table>

## Bring any model

Providers are declared once in `config.toml`; every agent (and the judge) picks a provider and a model.
API keys live in `.env` — never in the config, the database or the UI.

| Type | Covers | Auth |
|---|---|---|
| `anthropic` | Claude models through the Anthropic API (official SDK; prompt caching and refusal fallback on by default) | `ANTHROPIC_API_KEY` |
| `bedrock` | Any tool-capable model on AWS Bedrock (Converse API): Claude, Amazon Nova, Llama, Mistral… | AWS profile |
| `openai` | OpenAI models (official SDK, function calling, vision) | `OPENAI_API_KEY` |
| `openai_compatible` | Mistral, Gemini, Groq, OpenRouter, vLLM, **Ollama on your laptop** — anything speaking the OpenAI chat API | optional key |

```toml
default_provider = "anthropic"

[providers.anthropic]
type = "anthropic"
api_key_env = "ANTHROPIC_API_KEY"

[providers.ollama]
type = "openai_compatible"
base_url = "http://localhost:11434/v1"

[[agents]]
name = "Claude Sonnet 5.5 (vision)"
provider = "anthropic"
model_id = "claude-sonnet-5-5"
screenshot = true
```

Agents can also be created from the portal, which lists the models each provider exposes.
Adding a new provider type means implementing one `chat()` method in [`crashtest/providers.py`](crashtest/providers.py).

## Quick start

```bash
git clone https://github.com/abdelmana/Agentproof.git && cd Agentproof
cp config.example.toml config.toml      # pick providers, agents, budgets
cp .env.example .env                    # add the API keys you need

python -m venv .venv
.venv/bin/pip install -r requirements.txt          # Windows: .venv\Scripts\pip ...
.venv/bin/python -m playwright install chromium
(cd web && npm install && npm run build)
.venv/bin/python -m portal                          # → http://127.0.0.1:8765
```

On Windows, `portail.bat` does all of the above in one double-click. Requirements: Python 3.12+, Node 20+.

**With Docker** (Chromium included):

```bash
docker build -t agentproof .
docker run --rm -p 8765:8765 --env-file .env -v "$PWD/data:/app/data" agentproof
```

**In the browser:** open the repository in GitHub Codespaces — dependencies install themselves and the portal port is forwarded.
**Zero-cost try:** declare an Ollama provider and a local model with tool calling — no API key, nothing leaves your machine.

The portal ships with a **demo shop in two versions** — with four switchable traps (cookie wall, unnamed icon button,
custom date picker, CAPTCHA) and fixed — so the first run works without touching a real site.

Prefer the terminal? `python run.py` runs the tasks of `config.toml` and writes a self-contained HTML report;
`python run.py --no-traps` replays them on the fixed shop.

## Agent-readiness score

For each task: **80 × success rate + 10 × path efficiency + 10 × (1 − blocker penalty)**, capped at 49 while a blocking
obstacle is unresolved; the site score is the importance-weighted mean of its tasks, graded A–E.
Technical errors, runs awaiting review and cancelled runs are excluded from rates; every rate is shown with its
sample size and a 90 % Wilson interval (1–2 runs: *indicative*, 3–4: *reliable*, 5+: *publishable*).
A **regression** is flagged when the latest campaign drops 15+ points below the median of the previous three, or a
false success appears where there was none.

## Responsible testing

Built-in guardrails, on by default:

- **Read-only by default** on third-party sites; transactional tasks require the owner's written consent (name + date).
- `robots.txt` respected; per-domain pacing (30 s between runs, 20 runs / 24 h).
- Daily and monthly **budget caps**; a confirmation above a cost threshold; live cost on every run.
- Test data only: real-looking e-mail addresses are refused unless you confirm you own them.
- Media stays on your machine (`data/`), never in the repository.

Only test sites you own or have permission to test.

## Architecture

```
crashtest/          engine — usable on its own
  providers.py      one neutral chat interface; Bedrock, Anthropic, OpenAI, OpenAI-compatible adapters
  agent.py          the browsing loop and its tools
  browser.py        page observation (accessibility-aware element list), actions, highlighted proof captures
  judge.py          independent verdict + quote verification
  audit.py          blockers and fixes
  engine.py         one full run: browse → judge → capture exhibits → video
portal/             FastAPI API, SQLite (multi-workspace ready), run queue, cron scheduler, analytics
  worker.py         each run in its own process (killable, crash-isolated)
web/                React + TypeScript UI (Vite), hand-built SVG charts
demo_site/          the trap-switchable demo shop
tests/              pytest suite
```

Design notes live in [`DESIGN.md`](DESIGN.md) (International Typographic Style: white paper, black ink, hairline rules;
colour reserved for verdicts, with a palette validated for colour-vision deficiencies).

## Tests

```bash
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest
```

The suite covers provider message conversion and response parsing for every provider type, proof verification,
verdict codes, statistics, cron handling, safety guards and configuration loading. CI runs it on every push together
with the frontend build.

## Roadmap

- Localised UI (French translation of the interface)
- Accounts and multi-tenant workspaces (the data model is ready)
- A CI action: fail a deploy when agents can no longer complete critical journeys
- More agent perception modes (pure computer-use, accessibility tree only)
- A public benchmark of agent-readiness across popular sites

## License

Agentproof is released under the [Functional Source License, Version 1.1, ALv2 Future License](LICENSE.md) (FSL-1.1-ALv2).

- **You can** use it internally, audit your own sites or your clients' sites as a professional service, modify it,
  and use it for non-commercial education and research.
- **You cannot** offer it, or something substantially similar, as a competing commercial product or service.
- **Every version becomes Apache 2.0** two years after its release.

Copyright © 2026 abdelmana. For commercial licensing, partnerships or acquisition enquiries, open an issue or contact
[@abdelmana](https://github.com/abdelmana).
