import { randomBytes } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { getDb } from "../db/client.js";
import { listings, people, reactions } from "../db/schema.js";

/** How long one request to the ntfy server may take. It is tried twice. */
export const NOTIFY_TIMEOUT_MS = 5_000;
/** Rating changes by one person on one listing within this time send only the last one. */
export const RATING_DELAY_MS = 60_000;
/** How much of a comment goes into its notification, counted in characters. */
const COMMENT_EXCERPT = 100;

type Rating = (typeof reactions.$inferSelect)["value"];

const RATING_WORDS: Record<Rating, string> = { like: "likes", unsure: "is unsure about", no: "does not like" };

/** Anyone who knows a topic on a public ntfy server can read it, so it is the secret: 128 random bits. */
export function newTopic(): string {
  return `duomo-${randomBytes(16).toString("base64url")}`;
}

/** Empty turns notifications off. The message never repeats the value, which may hold a password. */
export function assertNtfyUrl(value: string): void {
  if (value === "") return;
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    /* reported below */
  }
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid NTFY_URL: expected an http(s) base URL without credentials, query or fragment.");
  }
}

export type NotifierOptions = {
  db: ReturnType<typeof getDb>;
  /** Empty means off: nothing is ever requested. */
  url: string;
  token: string;
  publicUrl: string;
  log: FastifyBaseLogger;
};

export type Notifier = ReturnType<typeof createNotifier>;

/**
 * Publishes to each person's ntfy topic. Nothing here is awaited by a request, throws into one, or logs a topic or
 * the token.
 */
export function createNotifier({ db, url, token, publicUrl, log }: NotifierOptions) {
  const stopped = new AbortController();
  /** Ratings waiting to be sent, by listing and person. */
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  const enabled = url !== "";

  async function post(body: string): Promise<void> {
    const attempt = new AbortController();
    const abort = () => attempt.abort();
    const timer = setTimeout(abort, NOTIFY_TIMEOUT_MS);
    stopped.signal.addEventListener("abort", abort);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body,
        redirect: "error",
        signal: attempt.signal,
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } finally {
      clearTimeout(timer);
      stopped.signal.removeEventListener("abort", abort);
    }
  }

  async function deliver(topic: string, title: string, message: string): Promise<void> {
    const body = JSON.stringify({ topic, title, message, ...(publicUrl ? { click: publicUrl } : {}) });
    for (let tries = 1; tries <= 2 && !stopped.signal.aborted; tries++) {
      try {
        await post(body);
        return;
      } catch (error) {
        if (tries < 2 || stopped.signal.aborted) continue;
        // Never the error itself: what a library puts into it is not ours to log.
        const reason = error instanceof Error && /^HTTP \d+$/.test(error.message) ? error.message : "request failed";
        log.warn({ reason }, "Notification could not be sent");
      }
    }
  }

  function publish(topic: string, title: string, message: string) {
    if (enabled && !stopped.signal.aborted) void deliver(topic, title, message);
  }

  /** Everybody with a topic but the person who acted. With no known actor, everybody. */
  function broadcast(actorId: string | null, title: string, message: string) {
    const rows = db.select({ id: people.id, topic: people.ntfyTopic }).from(people).where(isNotNull(people.ntfyTopic)).all();
    for (const row of rows) if (row.id !== actorId && row.topic) publish(row.topic, title, message);
  }

  /** A notification must never fail the request that caused it. */
  function safely(action: () => void) {
    if (!enabled || stopped.signal.aborted) return;
    try {
      action();
    } catch {
      log.warn("Notification could not be prepared");
    }
  }

  const titleOf = (listingId: string) =>
    db.select({ title: listings.title }).from(listings).where(eq(listings.id, listingId)).get()?.title;

  const nameOf = (personId: string) =>
    db.select({ name: people.name }).from(people).where(eq(people.id, personId)).get()?.name;

  /** Sent only if the rating still stands, so a removed listing or person says nothing. */
  function sendRating(listingId: string, personId: string, value: Rating) {
    const row = db
      .select({ value: reactions.value })
      .from(reactions)
      .where(and(eq(reactions.listingId, listingId), eq(reactions.personId, personId)))
      .get();
    const title = titleOf(listingId);
    const name = nameOf(personId);
    if (row?.value !== value || title === undefined || name === undefined) return;
    broadcast(personId, "New rating", `${name} ${RATING_WORDS[value]} ${title}`);
  }

  return {
    enabled,

    listingSaved(actorId: string | null, title: string) {
      safely(() => broadcast(actorId, "New home saved", title));
    },

    priceDown(actorId: string | null, title: string, previousEur: number, nextEur: number) {
      // At least 1 percent below, without a rounding error at exactly 1 percent.
      if (!(nextEur > 0 && (previousEur - nextEur) * 100 >= previousEur)) return;
      safely(() => broadcast(actorId, "Price down", `${title}: ${previousEur} EUR → ${nextEur} EUR`));
    },

    commented(actorId: string, listingId: string, body: string) {
      safely(() => {
        const title = titleOf(listingId);
        const name = nameOf(actorId);
        if (title === undefined || name === undefined) return;
        broadcast(actorId, `${name} commented on ${title}`, [...body].slice(0, COMMENT_EXCERPT).join(""));
      });
    },

    /** `null` is a cleared rating: it sends nothing and drops one still waiting. */
    rated(listingId: string, personId: string, value: Rating | null) {
      const key = JSON.stringify([listingId, personId]);
      clearTimeout(waiting.get(key));
      waiting.delete(key);
      if (value === null) return;
      safely(() => {
        const timer = setTimeout(() => {
          waiting.delete(key);
          safely(() => sendRating(listingId, personId, value));
        }, RATING_DELAY_MS);
        waiting.set(key, timer);
      });
    },

    test(topic: string) {
      publish(topic, "DuomoGrid", "Notifications work.");
    },

    /** Drops what is waiting and aborts what is being sent. */
    stop() {
      stopped.abort();
      for (const timer of waiting.values()) clearTimeout(timer);
      waiting.clear();
    },
  };
}
