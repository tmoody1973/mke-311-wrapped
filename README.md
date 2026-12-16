# Milwaukee 311 Wrapped

A Python data pipeline (`pipeline/`) plus a Vite + three.js static site (`site/`).

## Commands

- Pipeline tests: `uv run pytest`
- Site (from `site/`): `npm test`, `npm run typecheck`, `npm run build`

CI (`.github/workflows/ci.yml`) runs all of the above on every PR and push to `main`.
