import type { FastifyInstance } from "fastify";
import { installIngestGuard } from "../auth/guard.js";
import { parsePlaces } from "../domain/places.js";
import { readPlaces, writePlaces } from "../services/places-store.js";
import { forgetRemovedPlaces } from "../services/travel-times.js";

/** The household's important places, read and written as one list. */
export async function placesRoute(app: FastifyInstance) {
  installIngestGuard(app, "/places");

  app.get("/places", async () => ({ places: readPlaces(app.db) }));

  app.put("/places", async (request, reply) => {
    const body = request.body && typeof request.body === "object" ? (request.body as { places?: unknown }) : {};
    const parsed = parsePlaces(body.places, () => crypto.randomUUID());
    if ("error" in parsed) return reply.code(400).send(parsed);
    writePlaces(app.db, parsed.places);
    forgetRemovedPlaces(app.db, parsed.places);
    return parsed;
  });
}
