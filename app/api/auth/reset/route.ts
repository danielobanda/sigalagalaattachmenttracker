import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const { username } = await request.json();
    if (typeof username !== "string" || !username.trim()) {
      return NextResponse.json({ error: "Enter your username." }, { status: 400 });
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publishableKey || !serviceKey) {
      return NextResponse.json({ error: "Password reset is not configured. Contact the system administrator." }, { status: 503 });
    }
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: profile } = await admin.from("profiles").select("id,is_active").eq("username", username.trim()).maybeSingle();
    if (profile?.is_active) {
      const { data: authUser } = await admin.auth.admin.getUserById(profile.id);
      if (authUser.user?.email) {
        const publicClient = createClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
        await publicClient.auth.resetPasswordForEmail(authUser.user.email, {
          redirectTo: new URL("/auth/callback?next=/update-password", request.url).toString(),
        });
      }
    }
    return NextResponse.json({ ok: true });
  } catch {
    // Keep the response generic so the endpoint does not disclose account existence.
    return NextResponse.json({ ok: true });
  }
}
