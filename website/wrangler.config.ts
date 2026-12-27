import { defineWranglerConfig } from "wrangler/experimental-config";

// Tooling-side settings for the Wrangler bundler that cf delegates to.
// Worker configuration lives in cloudflare.config.ts.
export default defineWranglerConfig({
	assetsDirectory: "./public",
	types: {
		generate: false,
	},
});
