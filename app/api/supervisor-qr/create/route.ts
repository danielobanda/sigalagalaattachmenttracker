import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return NextResponse.json({ error: "Student-generated daily supervisor QR codes are retired. The ILO or System Admin issues workplace QR links from /workstation-qr." }, { status: 410 });
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key || !serviceKey) return NextResponse.json({ error: "Supervisor verification is not configured." }, { status: 503 });

    const sessionClient = createServerClient(url, key, {
      cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
    });
    const { data: auth, error: authError } = await sessionClient.auth.getUser();
    if (authError || !auth.user) return NextResponse.json({ error: "Sign in to access your supervisor QR code." }, { status: 401 });

    const admin = createSupabaseClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: student, error: studentError } = await admin.from("students").select("id").eq("profile_id", auth.user.id).maybeSingle();
    if (studentError || !student) return NextResponse.json({ error: "The signed-in account is not linked to a student record." }, { status: 403 });

    const { data: placement, error: placementError } = await admin.from("placements")
      .select("id,start_date,end_date,status").eq("student_id", student.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (placementError || !placement) return NextResponse.json({ error: "Submit your attachment placement first." }, { status: 404 });
    if (placement.status !== "active" || !placement.start_date || !placement.end_date) {
      return NextResponse.json({ error: "Your QR code becomes available after the ILO verifies your placement and confirms the three-month attachment dates." }, { status: 409 });
    }
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (today > placement.end_date) return NextResponse.json({ error: "Your three-month attachment period has ended. This supervisor QR is no longer active." }, { status: 410 });

    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("id,company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", placement.id).eq("student_id", student.id)
      .not("institution_verified_at", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "Your workplace supervisor contact must be confirmed by the ILO before accessing the QR code." }, { status: 409 });
    }

    const { data: existing, error: existingError } = await admin.from("supervisor_placement_qr_tokens")
      .select("token_value,expires_at,revoked_at").eq("placement_id", placement.id).maybeSingle();
    if (existingError) return NextResponse.json({ error: "Could not retrieve your existing supervisor QR code." }, { status: 500 });
    if (existing) {
      if (existing.revoked_at || new Date(existing.expires_at).getTime() <= Date.now()) {
        return NextResponse.json({ error: "The supervisor QR for this attachment period is no longer active." }, { status: 410 });
      }
      const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
      return NextResponse.json({ url: origin + "/verify-work/" + existing.token_value, expiresAt: existing.expires_at, reused: true, startDate: placement.start_date, endDate: placement.end_date }, { headers: { "Cache-Control": "no-store" } });
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(new Date(placement.end_date + "T00:00:00+03:00").getTime() + 24 * 60 * 60 * 1000).toISOString();
    const { error: insertError } = await admin.from("supervisor_placement_qr_tokens").insert({
      placement_id: placement.id, student_id: student.id, token_hash: tokenHash,
      token_value: token, created_by: auth.user.id, expires_at: expiresAt,
    });
    if (insertError) return NextResponse.json({ error: "Could not create the supervisor QR code. Please try again." }, { status: 500 });

    const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
    return NextResponse.json({ url: origin + "/verify-work/" + token, expiresAt, reused: false, startDate: placement.start_date, endDate: placement.end_date }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to access the supervisor QR code right now." }, { status: 500 });
  }
}
