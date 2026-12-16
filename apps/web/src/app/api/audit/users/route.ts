import { NextResponse } from "next/server";
import { listActiveUsers } from "@/lib/active-users";
import { withRole } from "@/lib/with-auth";

/** Super admin: only Active accounts, with last sign-in and latest action. See listActiveUsers. */
export async function GET() {
  const auth = await withRole(["SUPER_ADMIN"]);
  if (auth.response) return auth.response;
  return NextResponse.json({ users: await listActiveUsers() });
}
