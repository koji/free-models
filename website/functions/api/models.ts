interface Env {
  FREE_MODELS_KV: KVNamespace;
}

const KV_KEY = "openrouter:free-models:latest";
const HEALTH_KEY = "openrouter:free-models:health";

interface HealthMarkers {
  stale: boolean;
  consecutiveFailures: number;
  lastErrorAt: string | null;
}

// Failure markers live in the health key, written by the cron worker.
// They are merged into the catalog response here instead of being stored
// in the catalog payload, so a failing run never rewrites catalog data
// that an overlapping successful run may have just stored.
function healthMarkers(raw: string | null): HealthMarkers {
  const markers: HealthMarkers = { stale: false, consecutiveFailures: 0, lastErrorAt: null };
  if (!raw) return markers;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return markers;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return markers;
  const record = parsed as Record<string, unknown>;
  const failures = record["consecutiveFailures"];
  if (typeof failures === "number" && Number.isFinite(failures) && failures > 0) {
    markers.consecutiveFailures = Math.floor(failures);
    markers.stale = true;
  }
  if (typeof record["lastErrorAt"] === "string") markers.lastErrorAt = record["lastErrorAt"];
  return markers;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const kv = context.env.FREE_MODELS_KV;
  if (!kv) {
    return new Response(JSON.stringify({ error: "KV binding not configured" }), {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  const [raw, rawHealth] = await Promise.all([kv.get(KV_KEY), kv.get(HEALTH_KEY)]);
  if (!raw) {
    return new Response(JSON.stringify({ error: "data not yet available" }), {
      status: 503,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }

  let body = raw;
  try {
    const payload = JSON.parse(raw) as Record<string, unknown>;
    if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
      body = JSON.stringify({ ...payload, ...healthMarkers(rawHealth) });
    }
  } catch {
    // Unparseable catalog: serve it as stored, as before.
  }

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  });
};
