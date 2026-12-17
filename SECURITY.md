# Security and responsible use

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private vulnerability reporting
("Security" tab → "Report a vulnerability") and include steps to reproduce.

## Responsible testing

Agentproof drives a real browser on real websites. Only test sites you own or are explicitly allowed to test.

- Third-party sites are tested **read-only** by default; transactional tasks (creating accounts, placing orders)
  require the site owner's written consent, recorded in the task.
- `robots.txt` is honoured and runs are paced per domain.
- Use test data only (`@example.com` addresses, generated passwords, test cards).
- API keys belong in `.env`, which is git-ignored. Never commit `config.toml`, `.env`, `data/` or `rapports/`.
