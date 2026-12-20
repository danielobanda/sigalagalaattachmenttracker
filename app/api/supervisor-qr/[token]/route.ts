import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
function getAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supervisor verification is not configured.");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }
function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("254")) return "+" + digits;
  if (digits.length === 10 && digits.startsWith("0")) return "+254" + digits.slice(1);
  if (digits.length === 9 && /^[17]/.test(digits)) return "+254" + digits;
  return "";
}

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  return NextResponse.json({ error: "Daily supervisor approvals have been replaced by weekly digital logbook review. Use the new workstation QR link." }, { status: 410 });
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "This verification link is invalid." }, { status: 404 });
    const admin = getAdmin();
    const { data: qr, error } = await admin.from("supervisor_placement_qr_tokens")
      .select("id,placement_id,student_id,expires_at,revoked_at")
      .eq("token_hash", hashToken(token)).maybeSingle();
    if (error || !qr || qr.revoked_at) return NextResponse.json({ error: "This supervisor QR code is invalid." }, { status: 404 });
    if (new Date(qr.expires_at).getTime() <= Date.now()) return NextResponse.json({ error: "This supervisor QR code has expired because the three-month attachment period has ended." }, { status: 410 });

    const [{ data: placement }, { data: student }, { data: confirmation }] = await Promise.all([
      admin.from("placements").select("id,start_date,end_date,status,organizations(name,physical_address)").eq("id", qr.placement_id).maybeSingle(),
      admin.from("students").select("full_name,admission_number,course").eq("id", qr.student_id).maybeSingle(),
      admin.from("student_placement_confirmations").select("company_contact_name,company_contact_phone,institution_verified_at")
        .eq("placement_id", qr.placement_id).eq("student_id", qr.student_id).not("institution_verified_at", "is", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (!placement || !placement.start_date || !placement.end_date || placement.status !== "active" || !confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "The college has not verified this placement and workplace supervisor." }, { status: 409 });
    }
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (today < placement.start_date) return NextResponse.json({ error: "This QR code becomes active on the attachment start date." }, { status: 409 });
    if (today > placement.end_date) return NextResponse.json({ error: "The fixed three-month attachment period has ended." }, { status: 410 });

    const { data: entries, error: entriesError } = await admin.from("logbook_entries")
      .select("id,entry_date,tasks,skills,learning_reflection,status,reviewer_comment")
      .eq("student_id", qr.student_id).eq("placement_id", qr.placement_id)
      .eq("status", "submitted").gte("entry_date", placement.start_date).lte("entry_date", placement.end_date)
      .order("entry_date", { ascending: false });
    if (entriesError) {
      console.error("Supervisor QR logbook query failed", { code: entriesError.code, message: entriesError.message, details: entriesError.details, hint: entriesError.hint });
      return NextResponse.json({ error: "Could not load the student's submitted logbooks." }, { status: 500 });
    }

    const entryIds = (entries || []).map(entry => entry.id);
    const { data: photos } = entryIds.length ? await admin.from("attachment_documents")
      .select("id,logbook_entry_id,object_path,original_name,created_at")
      .eq("student_id", qr.student_id).in("logbook_entry_id", entryIds)
      .eq("document_type", "Work evidence photo").order("created_at", { ascending: false }) : { data: [] };
    const evidence = await Promise.all((photos || []).map(async photo => {
      const { data } = await admin.storage.from("attachment-documents").createSignedUrl(photo.object_path, 300);
      return data?.signedUrl ? { entryId: photo.logbook_entry_id, name: photo.original_name, url: data.signedUrl } : null;
    }));

    return NextResponse.json({
      placement: { startDate: placement.start_date, endDate: placement.end_date, company: (placement as any).organizations?.name || "Workplace not recorded", address: (placement as any).organizations?.physical_address || "" },
      student: student ? { name: student.full_name, admissionNumber: student.admission_number, course: student.course || null } : null,
      supervisor: { name: confirmation.company_contact_name, phoneMasked: confirmation.company_contact_phone.length >= 7 ? confirmation.company_contact_phone.slice(0,4) + "••••" + confirmation.company_contact_phone.slice(-3) : "registered phone" },
      entries: (entries || []).map(entry => ({ ...entry, evidence: evidence.filter(photo => photo?.entryId === entry.id) })),
      expiresAt: qr.expires_at,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load this workplace verification." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  return NextResponse.json({ error: "Daily supervisor approvals have been replaced by weekly digital logbook review. Use the new workstation QR link." }, { status: 410 });
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "This verification link is invalid." }, { status: 404 });
    const body = await request.json();
    const decision = body.decision;
    const entryId = typeof body.entryId === "string" ? body.entryId : "";
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    if (!entryId) return NextResponse.json({ error: "Select a submitted logbook entry to review." }, { status: 400 });
    if (!["approved", "rejected"].includes(decision)) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
    if (comment.length > 1000) return NextResponse.json({ error: "The comment must be 1,000 characters or fewer." }, { status: 400 });

    const admin = getAdmin();
    const tokenHash = hashToken(token);
    const { data: qr } = await admin.from("supervisor_placement_qr_tokens").select("id,placement_id,student_id,expires_at,revoked_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (!qr || qr.revoked_at || new Date(qr.expires_at).getTime() <= Date.now()) return NextResponse.json({ error: "This supervisor QR is invalid or the attachment period has ended." }, { status: 410 });

    const { data: activePlacement } = await admin.from("placements").select("start_date,end_date,status")
      .eq("id", qr.placement_id).eq("student_id", qr.student_id).maybeSingle();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (!activePlacement || !activePlacement.start_date || !activePlacement.end_date || activePlacement.status !== "active" || today < activePlacement.start_date || today > activePlacement.end_date) {
      return NextResponse.json({ error: "The QR code can only approve logbooks during the approved three-month attachment period." }, { status: 409 });
    }
    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", qr.placement_id).eq("student_id", qr.student_id)
      .not("institution_verified_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "The institution-verified workplace supervisor is unavailable." }, { status: 409 });
    }
    const suppliedPhone = typeof body.phone === "string" ? normalizePhone(body.phone) : "";
    const registeredPhone = normalizePhone(confirmation.company_contact_phone);
    if (!suppliedPhone || !registeredPhone || suppliedPhone !== registeredPhone) {
      return NextResponse.json({ error: "The phone number does not match the supervisor contact verified by the college." }, { status: 403 });
    }
    const { data, error } = await admin.rpc("complete_supervisor_placement_qr_review", {
      p_token_hash: tokenHash, p_logbook_entry_id: entryId, p_decision: decision,
      p_supervisor_name: confirmation.company_contact_name, p_supervisor_phone: confirmation.company_contact_phone,
      p_comment: comment || null,
    });
    if (error) {
      console.error("Supervisor QR review RPC failed", { code: error.code, message: error.message, details: error.details, hint: error.hint });
      return NextResponse.json({ error: "The review could not be saved. Please try again." }, { status: 500 });
    }
    if (data !== true) return NextResponse.json({ error: "This logbook entry has already been reviewed or is not part of this attachment." }, { status: 409 });
    return NextResponse.json({ ok: true, decision }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to submit the supervisor review." }, { status: 500 });
  }
}
