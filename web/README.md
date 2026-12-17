# Agentproof — web UI

React + TypeScript (Vite) front end of the portal. See the [main README](../README.md).

```bash
npm install
npm run dev     # http://localhost:5173, proxies /api and /media to the portal on :8765
npm run build   # web/dist, served by `python -m portal`
```

Charts are hand-built SVG (`src/charts/`); design tokens live in `src/index.css` (see [DESIGN.md](../DESIGN.md)).
