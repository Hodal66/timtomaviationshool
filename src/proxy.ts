import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { openTestMode } from "@/lib/open-test";

export async function proxy(req: NextRequest) {
  // A broken percent-encoding is a bad address, never a server error.
  try { decodeURIComponent(req.nextUrl.pathname); } catch { return new NextResponse("Not found", { status: 404 }); }
  if (req.nextUrl.pathname.startsWith("/courses")) return NextResponse.next();
  if (openTestMode()) return NextResponse.next(); // sign-in is off in open test mode (never on Production)
  const t = req.cookies.get("tas_session")?.value;
  try {
    if (!t) throw new Error();
    await jwtVerify(t, new TextEncoder().encode(process.env.AUTH_SECRET ?? ""));
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/login", req.url));
  }
}
export const config = { matcher: ["/courses/:path*", "/dashboard/:path*", "/admissions/:path*", "/payments/:path*", "/certificates/:path*", "/admin/:path*", "/enquiries/:path*", "/messages/:path*", "/executive/:path*", "/timetable/:path*", "/attendance/:path*"] };
