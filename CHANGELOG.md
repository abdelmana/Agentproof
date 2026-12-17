# Changelog

## Unreleased

- Relicensed under the Functional Source License 1.1 with an Apache 2.0 future license (FSL-1.1-ALv2):
  free for internal use, professional services, education and research; each version becomes Apache 2.0 after two years.

## v0.1.0 — first public release

**Agentproof sends real AI agents to do real tasks on a website and returns a verdict backed by verified proof.**

### Engine
- Browsing agent on Playwright: accessibility-aware element list, optional screenshot (vision mode), one tool call per turn
  (click, type, select, scroll, wait, back, finish, give up), plain-English error messages with the raw detail kept.
- Independent judge: verdict + up to three word-for-word quotes, each verified against the pages actually visited;
  a success without a verified quote becomes *needs review*; false successes are caught.
- Exhibits captured with the quote highlighted in the live page; one screenshot per step; full video with a verdict end card.
- Diagnostics: CAPTCHA, full-screen overlays, unnamed controls, unlabeled fields, non-semantic clickables — each with a fix.

### Models
- Provider layer with one neutral interface: `anthropic` (official SDK, prompt caching, refusal fallback),
  `bedrock` (Converse), `openai` (official SDK), `openai_compatible` (Mistral, Gemini, Groq, OpenRouter, Ollama, vLLM…).
- Providers in `config.toml`, keys in `.env`; agents and the judge each pick a provider and a model.

### Portal
- Today, Sites, Tasks (10 templates, safety levels, consent), Runs, Proof page, Analytics (per agent with Wilson
  intervals, blockers, per-site score, costs), Compare agents, Before / after, Schedules (cron), Agents, Settings.
- Run queue in isolated processes (cancel, timeout, crash recovery), budgets, per-domain pacing, robots.txt.
- Presentation mode: hides costs and IDs, masks e-mails and passwords, blurs third-party captures.
- Demo shop with four switchable traps.

### Project
- pytest suite, GitHub Actions CI (Python 3.12/3.13, web build, Docker image build), Dockerfile, dev container.
