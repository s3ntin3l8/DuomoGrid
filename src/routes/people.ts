import { and, asc, eq, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { installIngestGuard, trustedIdentity } from "../auth/guard.js";
import { currentPerson, type Person } from "../auth/person.js";
import { comments, people, reactions } from "../db/schema.js";
import { now } from "../services/clock.js";
import { deleteConversationsOf } from "../services/conversation-store.js";
import { bumpOpinionRevision } from "../services/opinion-revision.js";
import { newTopic } from "../services/notify.js";

/** The longest name a person may have, counted in characters rather than UTF-16 units. */
const NAME_MAX = 40;

type Parsed<T> = { value: T } | { error: string };

function parseName(value: unknown): Parsed<string> {
  const name = typeof value === "string" ? value.normalize("NFC").trim() : "";
  const length = [...name].length;
  if (length < 1 || length > NAME_MAX) return { error: `name: expected 1 to ${NAME_MAX} characters.` };
  return { value: name };
}

/** A missing, empty or null login means none. */
function parseLogin(value: unknown): Parsed<string | null> {
  if (value === undefined || value === null) return { value: null };
  if (typeof value !== "string") return { error: "login: expected text or null." };
  return { value: value.trim() || null };
}

function bodyOf(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/** Names for the people of the household. They attribute; they authorize nothing. */
export async function peopleRoute(app: FastifyInstance) {
  installIngestGuard(app, "/people");

  function all(): Person[] {
    return app.db
      .select({ id: people.id, name: people.name, login: people.login })
      .from(people)
      .orderBy(asc(people.createdAt), asc(people.name))
      .all();
  }

  /**
   * Which of name and login another person already has. The handlers do not await between this
   * check and their write, so two requests cannot both pass it.
   */
  function taken(name: string, login: string | null, exceptId?: string): string | null {
    const others = all().filter((person) => person.id !== exceptId);
    const folded = name.toLowerCase();
    if (others.some((person) => person.name.toLowerCase() === folded)) return "Another person already has this name.";
    if (login !== null && others.some((person) => person.login === login)) {
      return "Another person already has this login.";
    }
    return null;
  }

  app.get("/people", async (request) => {
    const me = currentPerson(app, request);
    const topics = new Map(app.db.select({ id: people.id, topic: people.ntfyTopic }).from(people).all().map((row) => [row.id, row.topic]));
    return {
      people: all().map((person) => {
        const topic = topics.get(person.id) ?? null;
        const view = { ...person, notifications: topic !== null };
        // The topic is the secret that reads a person's notifications, so only that person is told it.
        return person.id === me?.person.id ? { ...view, ntfyTopic: topic, ntfyUrl: app.config.NTFY_URL || null } : view;
      }),
      me: me ? { id: me.person.id, basis: me.basis } : null,
      proxyLogin: trustedIdentity(app, request),
    };
  });

  app.post("/people", async (request, reply) => {
    const body = bodyOf(request.body);
    const name = parseName(body.name);
    if ("error" in name) return reply.code(400).send(name);
    const login = parseLogin(body.login);
    if ("error" in login) return reply.code(400).send(login);
    const conflict = taken(name.value, login.value);
    if (conflict) return reply.code(409).send({ error: conflict });
    const person: Person = { id: crypto.randomUUID(), name: name.value, login: login.value };
    app.db.insert(people).values({ ...person, createdAt: now().toISOString() }).run();
    return reply.code(201).send(person);
  });

  app.patch<{ Params: { id: string } }>("/people/:id", async (request, reply) => {
    const current = all().find((person) => person.id === request.params.id);
    if (!current) return reply.code(404).send({ error: "Person not found." });
    const body = bodyOf(request.body);
    // A field that is not sent keeps its stored value, which the parsers accept unchanged.
    const name = parseName(body.name === undefined ? current.name : body.name);
    if ("error" in name) return reply.code(400).send(name);
    const login = parseLogin(body.login === undefined ? current.login : body.login);
    if ("error" in login) return reply.code(400).send(login);
    const conflict = taken(name.value, login.value, current.id);
    if (conflict) return reply.code(409).send({ error: conflict });
    if (body.notifications !== undefined && typeof body.notifications !== "boolean") {
      return reply.code(400).send({ error: "notifications: expected true or false." });
    }
    app.db.update(people).set({ name: name.value, login: login.value }).where(eq(people.id, current.id)).run();
    // Sending true while already on keeps the topic; off and on again makes a new one.
    if (body.notifications === true) {
      app.db.update(people).set({ ntfyTopic: newTopic() }).where(and(eq(people.id, current.id), isNull(people.ntfyTopic))).run();
    } else if (body.notifications === false) {
      app.db.update(people).set({ ntfyTopic: null }).where(eq(people.id, current.id)).run();
    }
    return { id: current.id, name: name.value, login: login.value };
  });

  app.post("/people/me/notify-test", async (request, reply) => {
    const me = currentPerson(app, request);
    if (!me) return reply.code(400).send({ error: "Choose who is using this device first." });
    if (!app.notify.enabled) return reply.code(409).send({ error: "Notifications are off on the server: NTFY_URL is not set." });
    const row = app.db.select({ topic: people.ntfyTopic }).from(people).where(eq(people.id, me.person.id)).get();
    if (!row?.topic) return reply.code(409).send({ error: "Turn notifications on first." });
    app.notify.test(row.topic);
    return reply.code(202).send({ queued: true });
  });

  app.delete<{ Params: { id: string } }>("/people/:id", async (request, reply) => {
    const { id } = request.params;
    const removed = app.db.transaction((tx) => {
      const rated = tx.delete(reactions).where(eq(reactions.personId, id)).run().changes;
      const said = tx.delete(comments).where(eq(comments.personId, id)).run().changes;
      if (rated + said > 0) bumpOpinionRevision(tx);
      deleteConversationsOf(tx, id);
      return tx.delete(people).where(eq(people.id, id)).run().changes;
    });
    if (removed === 0) return reply.code(404).send({ error: "Person not found." });
    return { deleted: true };
  });
}
