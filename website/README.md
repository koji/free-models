# OpenRouter Free Models — Website

Hourly updated list of free models on OpenRouter. One Cloudflare Worker serves the site, the API, and the hourly update.

- Scheduled run: fetches `https://openrouter.ai/api/v1/models` every hour, filters free models, stores to KV
- Static Assets: the site in `public/`, served by the same Worker
- `GET /api/models`: returns the KV payload with health markers merged in

Live at https://openrouter-free-models.baxin1919.workers.dev/

> Existing `scripts/post_openrouter_free_models.py` and `.github/workflows/post-openrouter-free-models.yml` are not modified.

## Architecture

- `website/src/worker.ts` — the Worker (plain TypeScript: `scheduled` for the hourly update, `fetch` for `/api/models`, `/health`, and the manual trigger)
- `website/cloudflare.config.ts` — Worker configuration for the `cf` CLI (name, cron trigger, KV binding)
- `website/wrangler.config.ts` — tooling settings for the Wrangler bundler that `cf` delegates to (the static assets directory)
- `website/public/` — static site (plain HTML/CSS/JS, no build), served as Workers Static Assets
- KV binding: `FREE_MODELS_KV`, keys: `openrouter:free-models:latest` (payload), `openrouter:free-models:health` (worker health)
- Stored payload: `{ updatedAt: ISO8601, count: number, models: [{ id, name, context_length }] }`
- Stored health: `{ consecutiveFailures: number, lastErrorAt: string | null, lastError: string | null }` (failure markers live only here; the API merges them into its response, so a failing run never rewrites the catalog)

## Setup

### 1. Create KV namespace

```bash
cd website
pnpm cf auth login
pnpm cf kv namespaces create --title FREE_MODELS_KV
```

Copy the returned `id` into `cloudflare.config.ts`:

```ts
env: {
	FREE_MODELS_KV: bindings.kv({
		id: "YOUR_KV_ID",
	}),
},
```

No preview namespace is needed. `cf dev` uses a local KV simulation unless the binding sets `dev: { remote: true }`.

### 2. Local dev

```bash
cd website
pnpm install
pnpm dev
# open http://localhost:8787
# Trigger the scheduled run manually:
# curl "http://localhost:8787/cdn-cgi/local/scheduled"
```

The local KV starts empty, so `/api/models` returns `503` until a scheduled run succeeds or the key is seeded:

```bash
pnpm cf kv keys put "openrouter:free-models:latest" \
  --namespace-id <KV_ID> --local --file seed.json
```

### 3. Deploy

```bash
cd website
pnpm cf auth login   # once; separate from any Wrangler login
pnpm deploy
```

`cf deploy` builds the Worker and its static assets and deploys both. Wrangler stays in `devDependencies` because `cf` uses it as the bundler for this project. No command in this repo calls Wrangler directly.

The manual trigger (`POST /__scheduled`) stays disabled until you set its secret on the Worker:

```bash
pnpm cf workers secrets update CRON_SECRET --worker openrouter-free-models
```

The secret is not declared in `cloudflare.config.ts`. A declared secret is required at deploy time, and this one is optional.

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
