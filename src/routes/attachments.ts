import type { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply } from "fastify";
import { and, asc, eq } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import type { getDb } from "../db/client.js";
import { attachments, listings } from "../db/schema.js";
import { ATTACHMENT_TYPES, cleanName, contentDisposition } from "../domain/attachments.js";
import type { Attachment, Upload } from "../services/attachment-store.js";

/** What the API says about a file. */
export type AttachmentView = Pick<Attachment, "id" | "name" | "mime" | "bytes" | "createdAt">;

const viewOf = ({ id, name, mime, bytes, createdAt }: Attachment): AttachmentView => ({ id, name, mime, bytes, createdAt });

/** Every listing's files, oldest first, read once per response. */
export function readAttachments(db: ReturnType<typeof getDb>): Map<string, AttachmentView[]> {
  const map = new Map<string, AttachmentView[]>();
  for (const row of db.select().from(attachments).orderBy(asc(attachments.createdAt)).all()) {
    const list = map.get(row.listingId) ?? [];
    list.push(viewOf(row));
    map.set(row.listingId, list);
  }
  return map;
}

const REFUSALS: Record<Exclude<Upload["kind"], "ok">, [number, string]> = {
  "no-listing": [404, "Listing not found."],
  empty: [400, "The file is empty."],
  "wrong-type": [415, "The file does not match its content type."],
  "file-limit": [413, "A file can be at most 25 MB."],
  "listing-limit": [413, "A listing can hold at most 250 MB of files."],
};

const BAD_NAME = { error: "A file name is required." };
const BAD_TYPE = { error: "Only PDF, JPEG, PNG and WebP files are accepted." };

export async function attachmentsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");

  // Only in this plugin: the body is handed on as a stream, so nothing is read before the guard has run.
  app.addContentTypeParser(ATTACHMENT_TYPES, (_request, payload, done) => done(null, payload));

  const rowOf = (listingId: string, id: string) =>
    app.db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, id), eq(attachments.listingId, listingId)))
      .all()[0];

  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: "Attachment not found." });

  app.post<{ Params: { id: string }; Querystring: { name?: unknown } }>("/listings/:id/attachments", async (request, reply) => {
    // The row's own id, so that no request value reaches a path.
    const listing = app.db.select({ id: listings.id }).from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!listing) return reply.code(404).send({ error: "Listing not found." });
    const name = cleanName(request.query.name);
    if (!name) return reply.code(400).send(BAD_NAME);
    const mime = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!mime && request.body === undefined) return reply.code(400).send({ error: "The file is empty." });
    if (!ATTACHMENT_TYPES.includes(mime)) return reply.code(415).send(BAD_TYPE);
    const body = request.body as Readable;
    const result = await app.attachments.save(listing.id, name, mime, body);
    // Lets the rest of a refused body drain, so that the client gets the answer.
    body.resume();
    if (result.kind === "ok") return reply.code(201).send(viewOf(result.attachment));
    const [status, error] = REFUSALS[result.kind];
    return reply.code(status).send({ error });
  });

  app.get<{ Params: { id: string; attachmentId: string } }>(
    "/listings/:id/attachments/:attachmentId",
    // A gallery asks for every picture at once, which would use up the default limit.
    { config: { rateLimit: { max: 1000, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const row = rowOf(request.params.id, request.params.attachmentId);
      const file = row ? await app.attachments.read(row.listingId, row.id) : null;
      if (!row || !file) return notFound(reply);
      return reply
        .header("x-content-type-options", "nosniff")
        .header("cache-control", "private")
        .header("content-security-policy", "sandbox")
        .header("content-disposition", contentDisposition(row.mime, row.name))
        .type(row.mime)
        .send(file);
    },
  );

  app.patch<{ Params: { id: string; attachmentId: string }; Body: { name?: unknown } | null }>(
    "/listings/:id/attachments/:attachmentId",
    async (request, reply) => {
      const row = rowOf(request.params.id, request.params.attachmentId);
      if (!row) return notFound(reply);
      const name = cleanName(request.body?.name);
      if (!name) return reply.code(400).send(BAD_NAME);
      app.db.update(attachments).set({ name }).where(eq(attachments.id, row.id)).run();
      return viewOf({ ...row, name });
    },
  );

  app.delete<{ Params: { id: string; attachmentId: string } }>(
    "/listings/:id/attachments/:attachmentId",
    async (request, reply) => {
      const row = rowOf(request.params.id, request.params.attachmentId);
      if (!row) return notFound(reply);
      app.db.delete(attachments).where(eq(attachments.id, row.id)).run();
      app.attachments.removeFile(row.listingId, row.id);
      return { deleted: true };
    },
  );
}
