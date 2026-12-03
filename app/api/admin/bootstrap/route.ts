import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function validSetupToken(configured: string | undefined, provided: string | null) {
  if (!configured || !provided) return false;
  const expected = Buffer.from(configured, "utf8");
  const actual = Buffer.from(provided, "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function POST(request: NextRequest) {
  const configuredToken = process.env.INITIAL_ADMIN_SETUP_TOKEN;
  const providedToken = request.headers.get("x-bootstrap-token");
  if (!validSetupToken(configuredToken, providedToken)) {
    return NextResponse.json({ error: "Setup token is invalid or setup is disabled." }, { status: 403 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "Server authentication is not configured." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid setup request." }, { status: 400 });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (
    !fullName || fullName.length > 120 ||
    username.length < 3 || username.length > 80 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 12 || password.length > 128
  ) {
    return NextResponse.json({ error: "Enter your name, username, valid email and a password of 12–128 characters." }, { status: 400 });
  }

  const admin = createSupabaseClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Fast pre-check for a useful response. The database trigger also takes an
  // advisory transaction lock and repeats this check atomically to stop races.
  const { count, error: countError } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true });

  if (countError) {
    return NextResponse.json({ error: "Unable to verify setup state." }, { status: 500 });
  }
  if ((count || 0) !== 0) {
    return NextResponse.json({ error: "Initial setup has already been completed." }, { status: 409 });
  }

  const { data, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { portal_role: "admin" },
    user_metadata: { username, full_name: fullName },
  });

  if (createError || !data.user) {
    return NextResponse.json({
      error: createError?.message.includes("Initial administrator setup has already been completed")
        ? "Initial setup has already been completed."
        : "Could not create the first administrator. Confirm the email is not already registered.",
    }, { status: 409 });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .update({
      username,
      full_name: fullName,
      contact_email: email,
      is_active: true,
    })
    .eq("id", data.user.id)
    .select("id,role")
    .single();

  if (profileError || !profile || profile.role !== "admin") {
    await admin.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: "The administrator profile could not be verified. The incomplete Auth account was rolled back." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    message: "Initial System Admin created. Remove INITIAL_ADMIN_SETUP_TOKEN from Vercel after signing in.",
  }, { status: 201 });
}
