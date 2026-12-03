import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const configuredToken = process.env.INITIAL_ADMIN_SETUP_TOKEN;
  const providedToken = request.headers.get("x-bootstrap-token");
  if (!configuredToken || !providedToken || providedToken !== configuredToken) {
    return NextResponse.json({ error: "Setup token is invalid or setup is disabled." }, { status: 403 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Server authentication is not configured." }, { status: 503 });
  const admin = createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true });
  if (error) return NextResponse.json({ error: "Unable to verify setup state." }, { status: 500 });
  if ((count || 0) !== 0) return NextResponse.json({ error: "Initial setup has already been completed." }, { status: 409 });
  const body = await request.json();
  const fullName = String(body.fullName || "").trim();
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!fullName || username.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
    return NextResponse.json({ error: "Enter your name, username, valid email and a password of at least 12 characters." }, { status: 400 });
  }
  const { data, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { portal_role: "admin" },
    user_metadata: { username, full_name: fullName },
  });
  if (createError || !data.user) return NextResponse.json({ error: "Could not create the first administrator. Confirm the email is not already registered." }, { status: 400 });
  await admin.from("profiles").update({ username, full_name: fullName, contact_email: email, is_active: true }).eq("id", data.user.id);
  return NextResponse.json({ ok: true, message: "Initial System Admin created. Remove INITIAL_ADMIN_SETUP_TOKEN from Vercel after signing in." }, { status: 201 });
}
