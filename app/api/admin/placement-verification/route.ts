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
    const [{ data: placements, error: placementsError }, { data: confirmations, error: confirmationsError }, { data: documents, error: documentsError }, { data: audit, error: auditError }] = await Promise.all([
      authorized.admin.from("placements")
        .select("id,status,start_date,end_date,created_at,students(full_name,admission_number,course,academic_year),organizations(name,physical_address)")
        .order("created_at", { ascending: false }),
      authorized.admin.from("student_placement_confirmations")
        .select("id,placement_id,company_contact_name,company_contact_phone,institution_verified_at,verification_comment,created_at")
        .order("created_at", { ascending: false }),
      authorized.admin.from("attachment_documents")
        .select("id,student_id,placement_id,bucket_id,object_path,original_name,mime_type,document_type,status,created_at")
        .order("created_at", { ascending: false }),
      authorized.admin.from("placement_verification_audit")
        .select("id,placement_id,decision,contact_method,contact_outcome,contacted_at,employer_contact_name,employer_contact_phone,notes,verified_by,created_at")
        .order("created_at", { ascending: false }).limit(100),
    ]);
    if (placementsError || confirmationsError || documentsError || auditError) {
      console.error("ILO placement verification GET failed", { placementsError, confirmationsError, documentsError, auditError });
      return NextResponse.json({ error: "Placement records or review history could not be loaded." }, { status: 500 });
    }

    const latest = new Map<string, any>();
    for (const item of confirmations || []) {
      if (!latest.has(item.placement_id)) latest.set(item.placement_id, item);
    }
    const docsByPlacement = new Map<string, any[]>();
    for (const doc of documents || []) {
      if (!doc.placement_id) continue;
      const list = docsByPlacement.get(doc.placement_id) || [];
      const { data: signed } = await authorized.admin.storage.from(doc.bucket_id).createSignedUrl(doc.object_path, 600);
      list.push({
        id: doc.id,
        original_name: doc.original_name,
        mime_type: doc.mime_type,
        document_type: doc.document_type,
        status: doc.status,
        created_at: doc.created_at,
        signedUrl: signed?.signedUrl || null,
      });
      docsByPlacement.set(doc.placement_id, list);
    }

    // Only show actual student-submitted attachment placements.
    // Students with no submitted placement confirmation are intentionally excluded.
    const rows = (placements || [])
      .filter((placement: any) => {
        const submitted = latest.get(placement.id);
        const organization = Array.isArray(placement.organizations) ? placement.organizations[0] : placement.organizations;
        const companyName = organization?.name;
        return Boolean(submitted && typeof companyName === "string" && companyName.trim().length > 0);
      })
      .map((placement: any) => ({
        ...placement,
        organizations: Array.isArray(placement.organizations) ? placement.organizations[0] || null : placement.organizations,
        contact: latest.get(placement.id),
        documents: docsByPlacement.get(placement.id) || [],
      }));

    return NextResponse.json({ placements: rows, records: audit || [] }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("ILO placement verification GET exception", error);
    return NextResponse.json({ error: "Unable to load placement review register." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authorized = await getAuthorizedAdmin(request);
    if ("response" in authorized) return authorized.response;
    const body = await request.json();
    const placementId = typeof body.placementId === "string" ? body.placementId : "";
    const confirmationId = typeof body.confirmationId === "string" ? body.confirmationId : "";
    const decision = body.decision;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : "";
    if (!placementId || !confirmationId || !["approve", "reject"].includes(decision) || notes.length < 5) {
      return NextResponse.json({ error: "Select a placement, decision and review note of at least five characters." }, { status: 400 });
    }
    const { data: submitted, error: confirmationError } = await authorized.admin.from("student_placement_confirmations")
      .select("id").eq("id", confirmationId).eq("placement_id", placementId).maybeSingle();
    if (confirmationError || !submitted) {
      return NextResponse.json({ error: "This student has not submitted this placement for review." }, { status: 404 });
    }
    const { data: placement, error: placementError } = await authorized.admin.from("placements")
      .select("id,organizations(name)").eq("id", placementId).maybeSingle();
    const placementOrganization = Array.isArray(placement?.organizations) ? placement.organizations[0] : placement?.organizations;
    if (placementError || !placement || !placementOrganization?.name?.trim()) {
      return NextResponse.json({ error: "A recorded attachment organisation is required before review." }, { status: 409 });
    }
    if (decision === "approve") {
      const { data: docs, error: docsError } = await authorized.admin.from("attachment_documents")
        .select("id,document_type").eq("placement_id", placementId);
      if (docsError || !docs?.some((doc: any) => doc.document_type === "Acceptance Letter")) {
        return NextResponse.json({ error: "The student must upload an Acceptance Letter before the placement can be approved." }, { status: 409 });
      }
    }
    const { data, error } = await authorized.admin.rpc("record_placement_verification", {
      p_placement_id: placementId,
      p_confirmation_id: confirmationId,
      p_decision: decision,
      p_contact_method: null,
      p_contact_outcome: null,
      p_contacted_at: null,
      p_employer_contact_name: null,
      p_employer_contact_phone: null,
      p_notes: notes,
      p_actor_id: authorized.actorId,
    });
    if (error) return NextResponse.json({ error: error.message || "Could not save the placement review." }, { status: 409 });
    return NextResponse.json(data || { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ILO placement verification POST exception", error);
    return NextResponse.json({ error: "Unable to process placement review. Please try again." }, { status: 500 });
  }
}
