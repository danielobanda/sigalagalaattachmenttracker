import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key || !serviceKey) return NextResponse.json({ error: "Supervisor verification is not configured." }, { status: 503 });

    const sessionClient = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: () => {},
      },
    });
    const { data: auth, error: authError } = await sessionClient.auth.getUser();
    if (authError || !auth.user) return NextResponse.json({ error: "Sign in to generate a supervisor QR code." }, { status: 401 });

    const body = await request.json();
    if (typeof body.entryId !== "string" || !body.entryId) return NextResponse.json({ error: "A logbook entry is required." }, { status: 400 });

    const admin = createSupabaseClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: student, error: studentError } = await admin.from("students").select("id").eq("profile_id", auth.user.id).maybeSingle();
    if (studentError || !student) return NextResponse.json({ error: "The signed-in account is not linked to a student record." }, { status: 403 });

    const { data: entry, error: entryError } = await admin.from("logbook_entries").select("id,status,placement_id").eq("id", body.entryId).eq("student_id", student.id).maybeSingle();
    if (entryError || !entry) return NextResponse.json({ error: "That logbook entry could not be found in your records." }, { status: 404 });
    if (!["submitted", "pending"].includes(String(entry.status).toLowerCase())) return NextResponse.json({ error: "Only a submitted, unreviewed logbook entry can receive a QR code." }, { status: 409 });

    if (!entry.placement_id) return NextResponse.json({ error: "Your logbook entry is not linked to an attachment placement." }, { status: 409 });
    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("id,company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", entry.placement_id).eq("student_id", student.id)
      .not("institution_verified_at", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "Your designated industrial supervisor's contact must be verified by the Attachment Office before generating a QR code." }, { status: 409 });
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const { data: created, error: insertError } = await admin.from("supervisor_qr_verifications").insert({
      logbook_entry_id: entry.id,
      token_hash: tokenHash,
      created_by: auth.user.id,
      expires_at: expiresAt,
    }).select("id").single();
    if (insertError || !created) return NextResponse.json({ error: "Could not create the supervisor QR code. Please try again." }, { status: 500 });

    // A newly generated QR replaces any earlier active QR for this same entry.
    const { error: invalidateError } = await admin.from("supervisor_qr_verifications")
      .update({ consumed_at: new Date().toISOString() })
      .eq("logbook_entry_id", entry.id)
      .is("consumed_at", null)
      .neq("id", created.id);
    if (invalidateError) {
      await admin.from("supervisor_qr_verifications").delete().eq("id", created.id);
      return NextResponse.json({ error: "Could not refresh the supervisor QR code. Please try again." }, { status: 500 });
    }

    const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
    return NextResponse.json({ url: origin + "/verify-work/" + token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to generate a QR code right now." }, { status: 500 });
  }
}
