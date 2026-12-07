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
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "This verification link is invalid." }, { status: 404 });
    const admin = getAdmin();
    const { data: verification, error } = await admin.from("supervisor_qr_verifications")
      .select("id,logbook_entry_id,expires_at,consumed_at,decision")
      .eq("token_hash", hashToken(token)).maybeSingle();
    if (error || !verification) return NextResponse.json({ error: "This QR code is invalid or has expired." }, { status: 404 });
    if (verification.consumed_at) return NextResponse.json({ error: "This work entry has already been reviewed.", reviewed: true, decision: verification.decision }, { status: 410 });
    if (new Date(verification.expires_at).getTime() <= Date.now()) return NextResponse.json({ error: "This QR code has expired. Ask the student to generate a new one." }, { status: 410 });

    const { data: entry, error: entryError } = await admin.from("logbook_entries")
      .select("id,entry_date,tasks,skills,learning_reflection,tools_used,challenges,hours_worked,status,student_id,placement_id")
      .eq("id", verification.logbook_entry_id).maybeSingle();
    if (entryError || !entry) return NextResponse.json({ error: "The submitted work entry is no longer available." }, { status: 404 });

    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", entry.placement_id).eq("student_id", entry.student_id)
      .not("institution_verified_at", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "The workplace supervisor contact has not been verified by the ILO / Attachment Office." }, { status: 409 });
    }

    const [{ data: student }, { data: placement }] = await Promise.all([
      admin.from("students").select("full_name,admission_number,course,department").eq("id", entry.student_id).maybeSingle(),
      entry.placement_id
        ? admin.from("placements").select("organizations(name,physical_address)").eq("id", entry.placement_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const { data: photos } = await admin.from("attachment_documents")
      .select("id,object_path,original_name,created_at")
      .eq("student_id", entry.student_id)
      .eq("logbook_entry_id", entry.id)
      .eq("document_type", "Work evidence photo")
      .order("created_at", { ascending: false }).limit(3);
    const evidence = await Promise.all((photos || []).map(async photo => {
      const { data } = await admin.storage.from("attachment-documents").createSignedUrl(photo.object_path, 300);
      return data?.signedUrl ? { name: photo.original_name, url: data.signedUrl } : null;
    }));

    return NextResponse.json({
      entry: {
        date: entry.entry_date, tasks: entry.tasks, skills: entry.skills || [],
        reflection: entry.learning_reflection, tools: entry.tools_used,
        challenges: entry.challenges, hours: entry.hours_worked, status: entry.status,
      },
      student: student ? { name: student.full_name, admissionNumber: student.admission_number, course: student.course || student.department } : null,
      workplace: (placement as any)?.organizations?.name || "Workplace not recorded",
      workplaceAddress: (placement as any)?.organizations?.physical_address || "",
      evidence: evidence.filter(Boolean),
      expiresAt: verification.expires_at,
      supervisor: { name: confirmation.company_contact_name, phoneMasked: confirmation.company_contact_phone.length >= 7 ? confirmation.company_contact_phone.slice(0, 4) + "••••" + confirmation.company_contact_phone.slice(-3) : "registered phone" },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load this work verification." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 32 || token.length > 100) return NextResponse.json({ error: "This verification link is invalid." }, { status: 404 });
    const body = await request.json();
    const decision = body.decision;
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    if (!["approved", "rejected"].includes(decision)) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
    if (comment.length > 1000) return NextResponse.json({ error: "The comment must be 1,000 characters or fewer." }, { status: 400 });

    const admin = getAdmin();
    const tokenHash = hashToken(token);
    const { data: verification } = await admin.from("supervisor_qr_verifications")
      .select("logbook_entry_id,consumed_at,expires_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (!verification || verification.consumed_at || new Date(verification.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "This QR code is invalid, expired or already used." }, { status: 410 });
    }
    const { data: entry } = await admin.from("logbook_entries").select("student_id,placement_id").eq("id", verification.logbook_entry_id).maybeSingle();
    if (!entry?.placement_id) return NextResponse.json({ error: "The work entry has no confirmed placement." }, { status: 409 });
    const { data: confirmation } = await admin.from("student_placement_confirmations")
      .select("company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", entry.placement_id).eq("student_id", entry.student_id)
      .not("institution_verified_at", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!confirmation?.institution_verified_at || !confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "The ILO-verified workplace supervisor contact is unavailable." }, { status: 409 });
    }
    const normalizePhone = (value: string) => {
      const digits = value.replace(/\D/g, "");
      if (digits.length === 12 && digits.startsWith("254")) return "+" + digits;
      if (digits.length === 10 && digits.startsWith("0")) return "+254" + digits.slice(1);
      if (digits.length === 9 && /^[17]/.test(digits)) return "+254" + digits;
      return "";
    };
    const suppliedPhone = typeof body.phone === "string" ? normalizePhone(body.phone) : "";
    const registeredPhone = normalizePhone(confirmation.company_contact_phone);
    if (!suppliedPhone || !registeredPhone || suppliedPhone !== registeredPhone) {
      return NextResponse.json({ error: "The phone number does not match the workplace supervisor contact verified by the ILO." }, { status: 403 });
    }
    const { data, error } = await admin.rpc("complete_supervisor_qr_verification", {
      p_token_hash: tokenHash,
      p_decision: decision,
      p_supervisor_name: confirmation.company_contact_name,
      p_supervisor_phone: confirmation.company_contact_phone,
      p_comment: comment || null,
    });
    if (error) return NextResponse.json({ error: "The review could not be saved. Please try again." }, { status: 500 });
    if (data !== true) return NextResponse.json({ error: "This QR code has expired or has already been used. Ask the student for a new code." }, { status: 410 });
    return NextResponse.json({ ok: true, decision }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to submit the supervisor review." }, { status: 500 });
  }
}
