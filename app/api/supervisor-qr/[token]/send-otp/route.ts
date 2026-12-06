import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomInt } from "node:crypto";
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
  const digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("254")) return "+" + digits;
  if (digits.length === 10 && digits.startsWith("0")) return "+254" + digits.slice(1);
  if (digits.length === 9 && /^[17]/.test(digits)) return "+254" + digits;
  return "";
}
function maskPhone(phone: string) { return phone.length >= 7 ? phone.slice(0, 4) + "••••" + phone.slice(-3) : "registered number"; }

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "Invalid verification link." }, { status: 404 });
    const body = await request.json();
    const suppliedPhone = typeof body.phone === "string" ? normalizeKenyanPhone(body.phone) : "";
    if (!suppliedPhone) return NextResponse.json({ error: "Enter a valid Kenyan mobile number." }, { status: 400 });

    const admin = adminClient();
    const tokenHash = hashToken(token);
    const { data: verification } = await admin.from("supervisor_qr_verifications")
      .select("id,logbook_entry_id,expires_at,consumed_at,otp_last_sent_at,otp_send_count,otp_window_started_at,otp_total_sends")
      .eq("token_hash", tokenHash).maybeSingle();
    if (!verification || verification.consumed_at || new Date(verification.expires_at).getTime() <= Date.now())
      return NextResponse.json({ error: "This QR code is invalid, expired or already used." }, { status: 410 });

    const { data: entry } = await admin.from("logbook_entries").select("student_id,placement_id").eq("id", verification.logbook_entry_id).maybeSingle();
    if (!entry?.placement_id) return NextResponse.json({ error: "No confirmed placement is linked to this work entry." }, { status: 409 });
    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", entry.placement_id).eq("student_id", entry.student_id)
      .not("institution_verified_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_phone)
      return NextResponse.json({ error: "The college has not verified this workplace supervisor contact yet." }, { status: 409 });
    const registeredPhone = normalizeKenyanPhone(confirmation.company_contact_phone);
    if (!registeredPhone || suppliedPhone !== registeredPhone)
      return NextResponse.json({ error: "That number does not match the supervisor contact verified by the college." }, { status: 403 });

    const now = Date.now();
    if (verification.otp_last_sent_at && now - new Date(verification.otp_last_sent_at).getTime() < 60_000)
      return NextResponse.json({ error: "Please wait one minute before requesting another code." }, { status: 429 });
    if (Number(verification.otp_total_sends || 0) >= 5) return NextResponse.json({ error: "This QR code has reached its SMS code limit. Ask the student to generate a new QR code." }, { status: 429 });
    const windowStart = verification.otp_window_started_at ? new Date(verification.otp_window_started_at).getTime() : 0;
    const sendCount = windowStart && now - windowStart < 15 * 60_000 ? Number(verification.otp_send_count || 0) : 0;
    if (sendCount >= 3) return NextResponse.json({ error: "Too many code requests. Generate a new QR code or try again later." }, { status: 429 });

    const username = process.env.AT_USERNAME;
    const apiKey = process.env.AT_API_KEY;
    if (!username || !apiKey) return NextResponse.json({ error: "SMS delivery is not configured yet. The college administrator must configure Africa's Talking SMS credentials." }, { status: 503 });
    const code = String(randomInt(100000, 1000000));
    const pepper = process.env.OTP_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const otpHash = createHmac("sha256", pepper).update(tokenHash + ":" + code).digest("hex");
    const message = "Sigalagala National Polytechnic supervisor verification code: " + code + ". It expires in 5 minutes. Do not share this code.";
    const sandbox = (process.env.AT_ENV || "").toLowerCase() === "sandbox";
    const endpoint = sandbox ? "https://api.sandbox.africastalking.com/version1/messaging" : "https://api.africastalking.com/version1/messaging";
    const params = new URLSearchParams({ username, to: registeredPhone, message });
    if (process.env.AT_SENDER_ID && !sandbox) params.set("from", process.env.AT_SENDER_ID);
    const smsResponse = await fetch(endpoint, {
      method: "POST",
      headers: { apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      cache: "no-store",
    });
    const smsResult = await smsResponse.json().catch(() => null);
    const recipient = smsResult?.SMSMessageData?.Recipients?.[0];
    if (!smsResponse.ok || Number(recipient?.statusCode) !== 101)
      return NextResponse.json({ error: "The SMS provider could not deliver the verification code. Please try again or contact the Attachment Office." }, { status: 502 });

    const { error: saveError } = await admin.from("supervisor_qr_verifications").update({
      otp_hash: otpHash,
      otp_expires_at: new Date(now + 5 * 60_000).toISOString(),
      otp_attempts: 0,
      otp_verified_at: null,
      otp_last_sent_at: new Date(now).toISOString(),
      otp_send_count: sendCount + 1,
      otp_total_sends: Number(verification.otp_total_sends || 0) + 1,
      otp_window_started_at: sendCount ? verification.otp_window_started_at : new Date(now).toISOString(),
    }).eq("id", verification.id).is("consumed_at", null);
    if (saveError) return NextResponse.json({ error: "The code was sent, but could not be linked to this QR. Please generate a new QR code." }, { status: 500 });
    return NextResponse.json({ ok: true, phone: maskPhone(registeredPhone), supervisorName: confirmation.company_contact_name || "Registered workplace supervisor" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to send a supervisor verification code." }, { status: 500 });
  }
}
