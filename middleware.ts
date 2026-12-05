import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  // The one-time first-admin bootstrap is intentionally public and must not
  // depend on refreshing or validating an existing Supabase browser session.
  if (request.nextUrl.pathname === "/api/admin/bootstrap") {
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
