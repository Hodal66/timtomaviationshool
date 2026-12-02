import { cookies } from "next/headers";
import { OPEN_COOKIE, openTestMode, pickRole } from "@/lib/open-test";
/** Open test mode only: choose which role to try the screens as. Anywhere else this route does not exist. */
export async function GET(req: Request) {
  if (!openTestMode()) return new Response("Not found", { status: 404 });
  const role = pickRole(new URL(req.url).searchParams.get("role"));
  (await cookies()).set(OPEN_COOKIE, role, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 8 * 3600 });
  return new Response(null, { status: 303, headers: { location: "/dashboard", "cache-control": "no-store" } });
}
