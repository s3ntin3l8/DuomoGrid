import type { FastifyInstance } from "fastify";
import { installIngestGuard } from "../auth/guard.js";
import { currentPerson } from "../auth/person.js";
import { deleteConversation, listConversations, readConversation } from "../services/conversation-store.js";

const NOT_FOUND = { error: "Conversation not found." };

/** Each person's saved conversations with the assistant. `POST /ai/chat` writes them. */
export async function conversationsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/ai");

  app.get("/ai/conversations", async (request) => {
    const me = currentPerson(app, request);
    return { conversations: me ? listConversations(app.db, me.person.id) : [] };
  });

  app.get<{ Params: { id: string } }>("/ai/conversations/:id", async (request, reply) => {
    const me = currentPerson(app, request);
    const found = me ? readConversation(app.db, request.params.id, me.person.id) : null;
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.delete<{ Params: { id: string } }>("/ai/conversations/:id", async (request, reply) => {
    const me = currentPerson(app, request);
    if (!me || !deleteConversation(app.db, request.params.id, me.person.id)) return reply.code(404).send(NOT_FOUND);
    return { deleted: true };
  });
}
