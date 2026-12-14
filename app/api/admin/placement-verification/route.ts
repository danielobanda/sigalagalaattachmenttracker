import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

async function getAuthorizedAdmin(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishableKey || !serviceKey) {
    return { response: NextResponse.json({ error: "Placement verification is not configured." }, { status: 503 }) };
  }
  const session = createServerClient(url, publishableKey, {
    cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
  });
  const { data: auth, error: authError } = await session.auth.getUser();
  if (authError || !auth.user) {
    return { response: NextResponse.json({ error: "Sign in to continue." }, { status: 401 }) };
  }
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: actor, error: actorError } = await admin.from("profiles")
    .select("id,role,is_active").eq("id", auth.user.id).maybeSingle();
  if (actorError || !actor?.is_active || !["admin", "ilo"].includes(actor.role)) {
    return { response: NextResponse.json({ error: "Only an active ILO officer or System Admin can access placement verification." }, { status: 403 }) };
  }
  return { admin, actorId: auth.user.id };
}

export async function GET(request: NextRequest) {
  try {
    const authorized = await getAuthorizedAdmin(request);
    if ("response" in authorized) return authorized.response;
    const [{ data: placements, error: placementsError }, { data: confirmations, error: confirmationsError }, { data: audit, error: auditError }] = await Promise.all([
      authorized.admin.from("placements")
        .select("id,status,start_date,end_date,created_at,students(full_name,admission_number,course),organizations(name,physical_address)")
        .order("created_at", { ascending: false }),
      authorized.admin.from("student_placement_confirmations")
        .select("id,placement_id,company_contact_name,company_contact_phone,institution_verified_at,verification_comment,created_at")
        .order("created_at", { ascending: false }),
      authorized.admin.from("placement_verification_audit")
        .select("id,placement_id,decision,contact_method,contact_outcome,contacted_at,employer_contact_name,employer_contact_phone,notes,verified_by,created_at")
        .order("created_at", { ascending: false }).limit(100),
    ]);
    if (placementsError || confirmationsError || auditError) {
      console.error("ILO placement verification GET failed", { placementsError, confirmationsError, auditError });
      return NextResponse.json({ error: "Placement records or verification history could not be loaded." }, { status: 500 });
    }
    const latest = new Map<string, any>();
    for (const item of confirmations || []) if (!latest.has(item.placement_id)) latest.set(item.placement_id, item);
    const rows = (placements || []).map((placement: any) => ({ ...placement, contact: latest.get(placement.id) || null }));
    return NextResponse.json({ placements: rows, records: audit || [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load verification history." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publishableKey || !serviceKey) {
      return NextResponse.json({ error: "Placement verification is not configured." }, { status: 503 });
    }

    const session = createServerClient(url, publishableKey, {
      cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
    });
    const { data: auth, error: authError } = await session.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    }

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: actor, error: actorError } = await admin.from("profiles")
      .select("id,role,is_active").eq("id", auth.user.id).maybeSingle();
    if (actorError || !actor?.is_active || !["admin", "ilo"].includes(actor.role)) {
      return NextResponse.json({ error: "Only an active ILO officer or System Admin can verify placements." }, { status: 403 });
    }

    const body = await request.json();
    const placementId = typeof body.placementId === "string" ? body.placementId : "";
    const confirmationId = typeof body.confirmationId === "string" ? body.confirmationId : "";
    const decision = body.decision;
    const contactMethod = body.contactMethod;
    const contactOutcome = body.contactOutcome;
    const contactedAt = typeof body.contactedAt === "string" ? body.contactedAt : "";
    const employerContactName = typeof body.employerContactName === "string" ? body.employerContactName.trim().slice(0, 160) : "";
    const employerContactPhone = typeof body.employerContactPhone === "string" ? body.employerContactPhone.trim().slice(0, 40) : "";
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : "";

    if (!placementId || !confirmationId || !["approve", "reject"].includes(decision)) {
      return NextResponse.json({ error: "Select a valid placement and decision." }, { status: 400 });
    }
    if (!["phone_call", "official_email", "physical_visit", "official_letter", "other"].includes(contactMethod)) {
      return NextResponse.json({ error: "Select how the employer was contacted." }, { status: 400 });
    }
    if (!["confirmed", "not_reached", "details_mismatch", "employer_denied", "pending"].includes(contactOutcome)) {
      return NextResponse.json({ error: "Select the employer contact outcome." }, { status: 400 });
    }
    if (!contactedAt || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(contactedAt) || Number.isNaN(Date.parse(contactedAt)) || notes.length < 5) {
      return NextResponse.json({ error: "Enter the contact date and a verification note of at least five characters." }, { status: 400 });
    }
    if (decision === "approve" && contactOutcome !== "confirmed") {
      return NextResponse.json({ error: "Approval is only allowed after the employer confirms the placement." }, { status: 400 });
    }

    const { data, error } = await admin.rpc("record_placement_verification", {
      p_placement_id: placementId,
      p_confirmation_id: confirmationId,
      p_decision: decision,
      p_contact_method: contactMethod,
      p_contact_outcome: contactOutcome,
      p_contacted_at: new Date(contactedAt).toISOString(),
      p_employer_contact_name: employerContactName || null,
      p_employer_contact_phone: employerContactPhone || null,
      p_notes: notes,
      p_actor_id: auth.user.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message || "Could not save the placement verification." }, { status: 409 });
    }
    return NextResponse.json(data || { ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to process placement verification. Please try again." }, { status: 500 });
  }
}
