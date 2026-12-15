import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logAudit, notify, salesInDivision, superAdminIds } from "@/lib/activity";
import { accessibleDivisionIds, withAuth, withRole } from "@/lib/with-auth";
import { divisionCreateSchema } from "@/lib/validation";

/** Everyone signed in sees the division list (needed to request access). */
export async function GET() {
  const auth = await withAuth();
  if (auth.response) return auth.response;
  // A Division head never learns anything about other divisions, not even their counts.
  const mine = auth.payload.role === "HEAD" ? await accessibleDivisionIds(auth.payload) : null;
  const divisions = await prisma.division.findMany({
    where: mine ? { id: { in: mine } } : undefined,
    orderBy: { name: "asc" },
    select: { id: true, name: true, active: true, _count: { select: { orders: true, users: true } } },
  });
  return NextResponse.json({ divisions });
}

export async function POST(req: Request) {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;
  const parsed = divisionCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a division name" }, { status: 400 });
  try {
    const division = await prisma.division.create({ data: { name: parsed.data.name } });
    await logAudit({ actor: auth.payload, action: "DIVISION_CREATED", category: "DIVISION", entityType: "Division", entityId: division.id, entityLabel: division.name, req });
    return NextResponse.json(division, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A division with that name already exists" }, { status: 409 });
  }
}
