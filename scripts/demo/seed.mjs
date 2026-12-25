// Saves the demo's listings through the server's own routes, so the demo shows exactly what a real save produces.
import { DEMO_ASSUMPTIONS, DEMO_LISTINGS } from "./listings.mjs";
import { DEMO_NOW, DEMO_TOKEN } from "./setup.mjs";

const headers = { authorization: `Bearer ${DEMO_TOKEN}` };

async function call(app, method, url, payload) {
  const response = await app.inject({ method, url, headers, payload });
  if (response.statusCode >= 300) throw new Error(`Demo ${method} ${url} failed: ${response.statusCode} ${response.body}`);
  return response.json();
}

/** Ids are random on a real server. Here a counter makes a second start produce the same ones. */
function useCountedIds() {
  const original = globalThis.crypto.randomUUID;
  let count = 0;
  globalThis.crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`;
  return () => {
    globalThis.crypto.randomUUID = original;
  };
}

export async function seedDemo(app) {
  const restore = useCountedIds();
  try {
    await call(app, "PUT", "/assumptions", DEMO_ASSUMPTIONS);
    for (const listing of DEMO_LISTINGS) {
      let id = "";
      for (const { at, ...change } of listing.saves) {
        // The server reads DEMO_NOW on every call, so each save gets its own date.
        process.env.DEMO_NOW = at;
        id = (await call(app, "POST", "/listings", { ...listing.body, ...change })).id;
      }
      if (listing.status) await call(app, "PATCH", `/listings/${id}`, { status: listing.status, notes: listing.notes });
    }
  } finally {
    process.env.DEMO_NOW = DEMO_NOW;
    restore();
  }
}
