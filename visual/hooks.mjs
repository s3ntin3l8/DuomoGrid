// visual-kit hooks (CONTRACT.md). Every scene opens the desk with the demo token, except the sign-in gate, and the
// browser never leaves the demo.
import { DEMO_TOKEN } from "../scripts/demo/setup.mjs";

/** A blank basemap. Real tiles would reach the network and change under the pictures. */
const BASEMAP = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#e8e4da" } }],
};

const DARK_BASEMAP = { ...BASEMAP, layers: [{ id: "background", type: "background", paint: { "background-color": "#0c0c0c" } }] };

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

export async function beforeScene({ context, scene }) {
  if (scene.name !== "gate") {
    await context.addInitScript((token) => window.localStorage.setItem("duomo.token", token), DEMO_TOKEN);
  }
  if (scene.name.endsWith("-german")) {
    await context.addInitScript(() => window.localStorage.setItem("duomo.language", "de"));
  }
  await context.route("https://tiles.openfreemap.org/**", (route) => route.fulfill(json(route.request().url().endsWith("/styles/dark") ? DARK_BASEMAP : BASEMAP)));

  if (scene.name === "shortlist-empty") {
    await context.route("**/listings", (route) => route.fulfill(json([])));
  }
  if (scene.name === "assistant-configured") {
    // The demo has no AI provider. Only the desk is told there is one, and the scene sends nothing to it.
    await context.route("**/ai/settings", (route) =>
      route.fulfill(
        json({ provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "demo-model", hasApiKey: false, autoExtractOnSave: false, configured: true }),
      ),
    );
  }
}
