import type { Prisma } from "@prisma/client";

/** Division / organization filter shared by the Reminder emails page and its download (query params divisionId, organizationId). */
export function reminderUserScope(sp: URLSearchParams): Prisma.UserWhereInput {
  const divisionId = Number(sp.get("divisionId")) || 0;
  const organizationId = Number(sp.get("organizationId")) || 0;
  return {
    ...(divisionId ? { divisions: { some: { divisionId } } } : {}),
    ...(organizationId ? { organizationId } : {}),
  };
}
