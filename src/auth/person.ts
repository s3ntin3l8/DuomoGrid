import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { people } from "../db/schema.js";
import { trustedIdentity } from "./guard.js";

export type Person = { id: string; name: string; login: string | null };

export type CurrentPerson = { person: Person; basis: "login" | "device" };

const columns = { id: people.id, name: people.name, login: people.login };

/**
 * Who a request counts as: the person linked to the proxy's user name, else the one the device names
 * in `X-Duomo-Person`. For attribution only. Call it behind the ingest guard; it grants nothing.
 */
export function currentPerson(app: FastifyInstance, request: FastifyRequest): CurrentPerson | null {
  const identity = trustedIdentity(app, request);
  if (identity !== null) {
    const person = app.db.select(columns).from(people).where(eq(people.login, identity)).get();
    if (person) return { person, basis: "login" };
  }
  const id = request.headers["x-duomo-person"];
  if (typeof id !== "string" || !id) return null;
  const person = app.db.select(columns).from(people).where(eq(people.id, id)).get();
  return person ? { person, basis: "device" } : null;
}
