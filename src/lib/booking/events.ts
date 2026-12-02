import "server-only";
import type { Kysely, Transaction } from "kysely";
import type { DB } from "@/lib/db/schema";

export interface EventInput {
  bookingId: string; type: string; from?: string | null; to?: string | null;
  actor: { type: "system" | "customer" | "user" | "provider"; id?: string | null; name?: string | null };
  note?: string | null; data?: Record<string, unknown> | null;
}

export async function logBookingEvent(q: Kysely<DB> | Transaction<DB>, e: EventInput) {
  await q.insertInto("booking_events").values({
    booking_id: e.bookingId, type: e.type, from_status: e.from ?? null, to_status: e.to ?? null,
    actor_type: e.actor.type, actor_id: e.actor.id ?? null, actor_name: e.actor.name ?? null,
    note: e.note ?? null, data: e.data ? JSON.stringify(e.data) : null,
  }).execute();
}
