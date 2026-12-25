# OpenRouter Free Models — Website

Hourly updated list of free models on OpenRouter. Cloudflare Workers Cron + Pages.

- Cron Worker: fetches `https://openrouter.ai/api/v1/models` every hour, filters free models, stores to KV
- Pages: static site (`public/`) + Pages Function (`functions/api/models.ts`) that reads KV

> Existing `scripts/post_openrouter_free_models.py` and `.github/workflows/post-openrouter-free-models.yml` are not modified.

## Architecture

- `website/src/cron.ts` — Cron Worker (plain TypeScript, `scheduled` + `fetch` for health check)
- `website/functions/api/models.ts` — Pages Function `GET /api/models`
- `website/public/` — static site (plain HTML/CSS/JS, no build)
- KV binding: `FREE_MODELS_KV`, keys: `openrouter:free-models:latest` (payload), `openrouter:free-models:health` (worker health)
- Stored payload: `{ updatedAt: ISO8601, count: number, models: [{ id, name, context_length }] }`
- Stored health: `{ consecutiveFailures: number, lastErrorAt: string | null, lastError: string | null }` (failure markers live only here; the API merges them into its response, so a failing run never rewrites the catalog)

## Setup

### 1. Create KV namespace

```bash
cd website
pnpm wrangler kv namespace create FREE_MODELS_KV
# preview:
pnpm wrangler kv namespace create FREE_MODELS_KV --preview
```

Copy the returned `id` values into `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "FREE_MODELS_KV"
id = "YOUR_KV_ID"
preview_id = "YOUR_PREVIEW_KV_ID"
```

### 2. Bind KV to Pages (dashboard)

Cloudflare Dashboard → Pages → your project → Settings → Functions → KV namespace bindings:

- Variable name: `FREE_MODELS_KV`
- KV namespace: same as above

### 3. Local dev

```bash
cd website
pnpm install

# Cron Worker (local, Miniflare KV)
pnpm dev:cron
# Trigger scheduled run manually:
# curl -X POST http://localhost:8787/__scheduled

# Pages + Functions (local)
pnpm dev:pages
# open http://localhost:8788
```

### 4. Deploy

```bash
cd website

# Cron Worker
pnpm deploy:cron

# Pages (static + Functions)
pnpm deploy:pages
# or: pnpm wrangler pages deploy public --project-name openrouter-free-models
```

## API

- `GET /api/models` → `200 { updatedAt, count, models, stale, consecutiveFailures, lastErrorAt }` with `Cache-Control: public, max-age=600` (the last three fields are merged in from the health key at read time)
  - `stale: true` or `consecutiveFailures > 0` → the site shows a staleness warning near the dataset info
- KV empty → `503 { error: "data not yet available" }`

## Data logic

- Free model = (id ends with `:free` or starts with `stealth/`) and every numeric field in `pricing` is `0`, with at least one numeric field present (mirrors `scripts/post_openrouter_free_models.py:is_free_model`)
- Source URL uses `?output_modalities=all` so speech and embedding free models are included
- Sorted by `model_id` (case-insensitive) by default
- On fetch or KV-write failure: the catalog payload is not touched (previous data kept, and an overlapping successful run cannot be rolled back), one retry with backoff, and the failure is recorded in `openrouter:free-models:health` as `{ consecutiveFailures, lastErrorAt, lastError }`; the counter resets to 0 on the next successful run (the small-list safety guard is not counted as a failure)

## Design

Uses 1881 Ventures design tokens (light background `#ffffff`, primary `#529fcb`, accent `#211f54`, border `#d5d5d5`).
