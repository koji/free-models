import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "openrouter-free-models",
		compatibilityDate: "2026-08-28",
		entrypoint: "src/worker.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 * * * *",
			}),
		],
		env: {
			FREE_MODELS_KV: bindings.kv({
				id: "b7d5e8b3bde54ab480f34f7cbe92e49a",
			}),
			// CRON_SECRET is intentionally not declared. A declared secret is
			// required at deploy time, and the manual trigger is optional:
			// it stays disabled until the secret is set on the Worker.
		},
	},
});
