# Free Models on OpenRouter

An hourly list of the free models on [OpenRouter](https://openrouter.ai/), published as a website and as Bluesky posts.

- Website: https://openrouter-free-models.baxin1919.workers.dev/
- Bluesky: https://bsky.app/profile/baxin.bsky.social
- Source list on OpenRouter: https://openrouter.ai/models?q=free

<img width="480" alt="OpenRouter Free Models website" src="https://github.com/user-attachments/assets/3bfd9fa2-cdf4-44d3-a1d0-8b848d01753f" />

## What counts as free

Both the website and the Bluesky bot read `GET https://openrouter.ai/api/v1/models?output_modalities=all`. The `output_modalities=all` parameter keeps speech and embedding models in the result, not only text models.

A model counts as free when both conditions hold:

1. Its ID ends with `:free`, or starts with `stealth/`.
2. Its `pricing` object has at least one numeric field, and every numeric field is `0`.

The rule lives in two places, one per publisher: `isFreeModel` in `website/src/worker.ts` and `is_free_model` in `scripts/post_openrouter_free_models.py`. Change both when the rule changes. A shared conformance fixture, `scripts/tests/fixtures/free-model-cases.json`, pins the agreed behavior of both implementations. Update the fixture first, then make both suites pass:

```bash
python3 -m unittest discover -s scripts/tests -v
node website/tests/worker.filter.test.mts   # Node >= 22.18
```

Details, including the three edge cases where Python and TypeScript legitimately disagree, are in [`scripts/tests/README.md`](scripts/tests/README.md).

## Website

One Cloudflare Worker runs the site. Its Cron trigger fires every hour (`0 * * * *`), fetches the model list, applies the free rule, and writes the result to Cloudflare KV under the key `openrouter:free-models:latest`. The same Worker serves the static page from Workers Static Assets and returns the stored payload at `GET /api/models`. The project uses the `cf` CLI for development and deployment.

The page shows each model's ID, name, and context length. It has a search box that filters by ID or name, and each column header sorts the table. A model first seen within the last 7 days gets a NEW badge with its first-seen date.

Two guards keep bad data off the page:

- If the fetch fails, the cron retries once after a short wait. If it still fails, KV keeps the previous payload, and the failure is recorded in a separate health key, `openrouter:free-models:health`. The page then shows a staleness warning with the number of failed runs in a row. A successful run resets the counter.
- If a fresh list has fewer than half as many models as the stored one, the cron keeps the previous payload instead of publishing the short list. This guard does not count as a failure.

### API

`GET https://openrouter-free-models.baxin1919.workers.dev/api/models` returns the stored payload as JSON, with `Cache-Control: public, max-age=600`.

```json
{
  "version": 2,
  "updatedAt": "2026-12-25T01:00:14.967Z",
  "count": 29,
  "newWindowDays": 7,
  "stale": false,
  "consecutiveFailures": 0,
  "lastErrorAt": null,
  "models": [
    {
      "id": "example/model:free",
      "name": "Example Model (free)",
      "context_length": 262144,
      "firstSeenAt": "2026-12-03T01:00:42.864Z"
    }
  ]
}
```

`firstSeenAt` records when the cron first saw the model in the free list. The NEW badge compares it against `updatedAt` and `newWindowDays`. Before the first cron run writes to KV, the endpoint returns `503` with `{ "error": "data not yet available" }`.

`stale`, `consecutiveFailures`, and `lastErrorAt` come from the health key and are merged into the response when it is read. They are not stored in the catalog payload, so a failing run never rewrites catalog data that an overlapping successful run may have just stored. `stale` is `true` exactly when `consecutiveFailures` is above 0.

Setup, local development, and deployment steps are in [`website/README.md`](website/README.md).

## Bluesky bot

A GitHub Actions workflow runs `scripts/post_openrouter_free_models.py` twice a day, at 00:00 and 12:00 UTC (09:00 and 21:00 JST). It also runs on manual dispatch.

The script fetches the same model list, applies the same free rule, and posts the model IDs to Bluesky. A list that does not fit in one 300-character post goes out as a numbered reply thread.

The fetch makes up to 3 attempts, waiting 1s and then 2s between them. Only transient failures retry: connection errors, timeouts, HTTP 429, and HTTP 5xx. Other 4xx responses, parse errors, and code bugs fail at once.

If the model list is identical to the last posted one, the script skips posting and exits 0 without logging in to Bluesky. The last posted list is kept in `.github/bluesky-last-posted.json`, written only after a successful post. A missing or corrupt state file counts as unknown and triggers a normal post. Persisting that file across GitHub Actions runs takes a workflow change: `permissions: contents: write` on the job, plus a step after the poster that commits the file back. Without it, the state is lost with the runner and every run posts.

The workflow needs two repository secrets:

- `BLUESKY_IDENTIFIER`: the account handle, without the leading `@`
- `BLUESKY_APP_PASSWORD`: an app password for that account

To run the script locally:

```bash
pip install -r requirements.txt
BLUESKY_IDENTIFIER=your.handle BLUESKY_APP_PASSWORD=your-app-password \
  python scripts/post_openrouter_free_models.py
```

This posts to the account right away, unless the list matches `.github/bluesky-last-posted.json`. There is no dry-run mode.

## Repository layout

```text
scripts/post_openrouter_free_models.py   Bluesky poster (Python)
scripts/tests/                           Shared free-rule fixture and Python suite
.github/workflows/                       Schedule for the poster
website/src/worker.ts                    Worker: hourly cron, GET /api/models, health
website/cloudflare.config.ts             Worker configuration for the cf CLI
website/tests/                           TypeScript suite for the shared fixture
website/public/                          Static site, plain HTML, CSS, and JS
website/README.md                        Website setup and deployment
.opencode/skills/verify-free-models/     End-to-end verification skill for the website
```

## Notes

This project is not affiliated with OpenRouter. Free models come and go as providers change their pricing, so the list is a snapshot of the last successful fetch, not a promise that a model stays free.
