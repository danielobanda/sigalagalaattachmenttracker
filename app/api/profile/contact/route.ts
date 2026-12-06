import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publishableKey || !serviceKey) return NextResponse.json({ error: "Profile contact updates are not configured." }, { status: 503 });

    const session = createServerClient(url, publishableKey, {
      cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
    });
    const { data: auth, error: authError } = await session.auth.getUser();
    if (authError || !auth.user) return NextResponse.json({ error: "Sign in to update your contact details." }, { status: 401 });

    const body = await request.json();
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (phone.length < 9 || phone.length > 24 || !/^[+0-9() .-]+$/.test(phone))
      return NextResponse.json({ error: "Enter a valid contact phone number." }, { status: 400 });

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("id,role,is_active").eq("id", auth.user.id).maybeSingle();
    if (profileError || !profile?.is_active || profile.role !== "student")
      return NextResponse.json({ error: "Only an active student account can use this contact update." }, { status: 403 });

    const { error: profileUpdateError } = await admin.from("profiles").update({ phone }).eq("id", auth.user.id);
    if (profileUpdateError) return NextResponse.json({ error: "Could not update your portal contact number." }, { status: 500 });
    const { error: studentUpdateError } = await admin.from("students").update({ phone }).eq("profile_id", auth.user.id);
    if (studentUpdateError) return NextResponse.json({ error: "Portal contact updated, but the student register could not be synchronized. Contact the Registrar." }, { status: 500 });

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to update your contact details." }, { status: 500 });
  }
}
