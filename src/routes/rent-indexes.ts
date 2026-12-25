import type { FastifyInstance } from "fastify";
import { installIngestGuard } from "../auth/guard.js";
import { MAX_RENT_INDEXES, parseRentIndex } from "../domain/valuation/rent-index.js";
import { readRentIndexes, writeRentIndexes } from "../services/rent-index-store.js";

/** The owner's copies of the Mietspiegel tables of the cities they care about. Nothing is fetched. */
export async function rentIndexesRoute(app: FastifyInstance) {
  installIngestGuard(app, "/rent-indexes");

  app.get("/rent-indexes", async () => readRentIndexes(app.db));

  app.put<{ Params: { id: string } }>("/rent-indexes/:id", async (request, reply) => {
    const parsed = parseRentIndex(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const { index } = parsed;
    if (index.id !== request.params.id) return reply.code(400).send({ error: "id: must match the id in the address." });
    const indexes = readRentIndexes(app.db);
    const at = indexes.findIndex((item) => item.id === index.id);
    if (at >= 0) indexes[at] = index;
    else if (indexes.length >= MAX_RENT_INDEXES) {
      return reply.code(400).send({ error: `At most ${MAX_RENT_INDEXES} rent indexes can be stored. Delete one first.` });
    } else indexes.push(index);
    writeRentIndexes(app.db, indexes);
    return index;
  });

  app.delete<{ Params: { id: string } }>("/rent-indexes/:id", async (request, reply) => {
    const indexes = readRentIndexes(app.db);
    const left = indexes.filter((item) => item.id !== request.params.id);
    if (left.length === indexes.length) return reply.code(404).send({ error: "Rent index not found." });
    writeRentIndexes(app.db, left);
    return { deleted: true };
  });
}
