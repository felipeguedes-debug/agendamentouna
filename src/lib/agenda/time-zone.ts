import type { PracticeScopedClient } from "@/lib/db";
import { DEFAULT_TIME_ZONE } from "@/lib/dates/zoned";

/** The time zone of the practice's first active location (D-41). */
export async function agendaTimeZone(db: PracticeScopedClient) {
  const location = await db.location.findFirst({ where: { active: true }, orderBy: { createdAt: "asc" }, select: { timeZone: true } });
  return location?.timeZone ?? DEFAULT_TIME_ZONE;
}
