import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return NextResponse.json({ error: "Server authentication is not configured." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid registration request." }, { status: 400 });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (
    !fullName || fullName.length > 120 ||
    username.length < 3 || username.length > 80 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 6 || password.length > 128
  ) {
    return NextResponse.json({ error: "Enter your name, username, valid email and a password of 6–128 characters." }, { status: 400 });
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

  // Issue a short-lived, server-generated handoff token. The database trigger
  // accepts this token only once and only for the email reserved here. This
  // avoids depending on Auth propagating app_metadata before its INSERT trigger.
  const bootstrapToken = crypto.randomUUID();
  const { error: reservationError } = await admin.rpc("reserve_initial_admin_bootstrap", {
    p_email: email,
    p_token: bootstrapToken,
  });
  if (reservationError) {
    console.error("Initial administrator reservation failed:", reservationError);
    return NextResponse.json({ error: "Unable to reserve the first administrator setup. Please retry." }, { status: 500 });
  }

  // The database trigger consumes the one-time reservation atomically.
  const { data, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { portal_role: "admin" },
    user_metadata: { username, full_name: fullName, bootstrap_token: bootstrapToken },
  });

  if (createError || !data.user) {
    const message = createError?.message ?? "Supabase did not return a user account.";
    const code = createError?.code ?? "";

    // Do not label every Auth/trigger failure as a duplicate email. Supabase
    // can reject creation for database-trigger, configuration, or validation
    // errors even when the email is not present in auth.users.
    console.error("Initial administrator creation failed:", { code, message });

    if (
      code === "email_exists" ||
      /already registered|email.*already.*(exist|use)|duplicate key.*email/i.test(message)
    ) {
      return NextResponse.json({
        error: "This email is already registered in Supabase Auth. Use the sign-in page or another email address.",
      }, { status: 409 });
    }

    if (/Initial administrator setup has already been completed/i.test(message)) {
      return NextResponse.json({
        error: "Initial setup has already been completed. Sign in with the existing administrator account.",
      }, { status: 409 });
    }

    if (/Registration must match a student record/i.test(message)) {
      return NextResponse.json({
        error: "The database applied the student-registration rule to the administrator account. The admin role trigger needs correction; this is not an existing-email problem.",
      }, { status: 500 });
    }

    return NextResponse.json({
      error: "Administrator creation failed because of a Supabase Auth or database error. The email was not confirmed as a duplicate. Please retry after the server configuration is checked.",
    }, { status: 500 });
  }

  // Remove the transient handoff token and persist the trusted role metadata.
  const { error: metadataError } = await admin.auth.admin.updateUserById(data.user.id, {
    app_metadata: { portal_role: "admin" },
    user_metadata: { username, full_name: fullName },
  });
  if (metadataError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: "The administrator account could not be secured. The incomplete account was rolled back." }, { status: 500 });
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
    email,
    message: "System Admin account created. You can now sign in.",
  }, { status: 201 });
}
