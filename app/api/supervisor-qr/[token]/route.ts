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

    const [{ data: student }, { data: placement }] = await Promise.all([
      admin.from("students").select("full_name,admission_number,course,department").eq("id", entry.student_id).maybeSingle(),
      entry.placement_id
        ? admin.from("placements").select("organizations(name,physical_address)").eq("id", entry.placement_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const entryDay = new Date(entry.entry_date + "T12:00:00Z");
    const from = new Date(entryDay.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(entryDay.getTime() + 48 * 60 * 60 * 1000).toISOString();
    const { data: photos } = await admin.from("attachment_documents")
      .select("id,object_path,original_name,created_at")
      .eq("student_id", entry.student_id)
      .eq("document_type", "Work evidence photo")
      .gte("created_at", from).lte("created_at", to)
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
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const decision = body.decision;
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "Enter the supervisor's full name." }, { status: 400 });
    if (!/^[+0-9() .-]{7,32}$/.test(phone)) return NextResponse.json({ error: "Enter a valid company contact phone number." }, { status: 400 });
    if (!["approved", "rejected"].includes(decision)) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
    if (comment.length > 1000) return NextResponse.json({ error: "The comment must be 1,000 characters or fewer." }, { status: 400 });

    const admin = getAdmin();
    const { data, error } = await admin.rpc("complete_supervisor_qr_verification", {
      p_token_hash: hashToken(token),
      p_decision: decision,
      p_supervisor_name: name,
      p_supervisor_phone: phone,
      p_comment: comment || null,
    });
    if (error) return NextResponse.json({ error: "The review could not be saved. Please try again." }, { status: 500 });
    if (data !== true) return NextResponse.json({ error: "This QR code has expired or has already been used. Ask the student for a new code." }, { status: 410 });
    return NextResponse.json({ ok: true, decision }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to submit the supervisor review." }, { status: 500 });
  }
}
