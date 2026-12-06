import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supervisor verification is not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }
function normalizeKenyanPhone(value: string) {
  const digits = value.replace(/\\D/g, "");
  if (digits.length === 12 && digits.startsWith("254")) return "+" + digits;
  if (digits.length === 10 && digits.startsWith("0")) return "+254" + digits.slice(1);
  if (digits.length === 9 && /^[17]/.test(digits)) return "+254" + digits;
  return "";
}

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "Invalid verification link." }, { status: 404 });
    const body = await request.json();
    const phone = typeof body.phone === "string" ? normalizeKenyanPhone(body.phone) : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!phone || !/^\\d{6}$/.test(code)) return NextResponse.json({ error: "Enter the registered phone number and six-digit code." }, { status: 400 });

    const admin = adminClient();
    const tokenHash = hashToken(token);
    const { data: verification } = await admin.from("supervisor_qr_verifications")
      .select("id,logbook_entry_id,otp_expires_at,otp_attempts,consumed_at,expires_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (!verification || verification.consumed_at || new Date(verification.expires_at).getTime() <= Date.now())
      return NextResponse.json({ error: "This QR code is invalid, expired or already used." }, { status: 410 });
    if (!verification.otp_expires_at || new Date(verification.otp_expires_at).getTime() <= Date.now())
      return NextResponse.json({ error: "The code has expired. Request a new one." }, { status: 410 });
    if (Number(verification.otp_attempts || 0) >= 5)
      return NextResponse.json({ error: "Too many incorrect attempts. Generate a new QR code." }, { status: 429 });

    const { data: entry } = await admin.from("logbook_entries").select("student_id,placement_id").eq("id", verification.logbook_entry_id).maybeSingle();
    if (!entry?.placement_id) return NextResponse.json({ error: "No confirmed placement is linked to this work entry." }, { status: 409 });
    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("company_contact_phone,institution_verified_at")
      .eq("placement_id", entry.placement_id).eq("student_id", entry.student_id)
      .not("institution_verified_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const digits = confirmation?.company_contact_phone?.replace(/\\D/g, "") || "";
    const registered = digits.startsWith("254") ? "+" + digits : digits.startsWith("0") ? "+254" + digits.slice(1) : digits.length === 9 ? "+254" + digits : "";
    if (!confirmation?.institution_verified_at || phone !== registered)
      return NextResponse.json({ error: "The number does not match the college-verified supervisor contact." }, { status: 403 });

    const pepper = process.env.OTP_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const otpHash = createHmac("sha256", pepper).update(tokenHash + ":" + code).digest("hex");
    const { data, error } = await admin.rpc("verify_supervisor_qr_otp", { p_token_hash: tokenHash, p_otp_hash: otpHash });
    if (error) return NextResponse.json({ error: "Could not verify the code. Please try again." }, { status: 500 });
    if (data !== true) return NextResponse.json({ error: "Incorrect code or expired verification. Check the code and try again." }, { status: 400 });
    return NextResponse.json({ ok: true, verified: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to verify the supervisor code." }, { status: 500 });
  }
}
