import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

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
    if (actorError || !actor?.is_active || actor.role !== "admin") {
      return NextResponse.json({ error: "Only an active Attachment Office administrator can verify placements." }, { status: 403 });
    }

    const body = await request.json();
    const placementId = typeof body.placementId === "string" ? body.placementId : "";
    const decision = body.decision;
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) : "";
    if (!placementId || !["approve", "reject"].includes(decision)) {
      return NextResponse.json({ error: "Select a valid placement and decision." }, { status: 400 });
    }
    if (decision === "reject" && comment.length < 5) {
      return NextResponse.json({ error: "Add a short explanation so the student knows what to correct." }, { status: 400 });
    }

    const { data: placement, error: placementError } = await admin.from("placements")
      .select("id,status").eq("id", placementId).maybeSingle();
    if (placementError || !placement) {
      return NextResponse.json({ error: "Placement record not found." }, { status: 404 });
    }

    const { data: confirmation, error: confirmationError } = await admin.from("student_placement_confirmations")
      .select("id,company_contact_name,company_contact_phone,institution_verified_at")
      .eq("placement_id", placementId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (confirmationError || !confirmation) {
      return NextResponse.json({ error: "The student has not submitted workplace supervisor details yet." }, { status: 409 });
    }
    if (!confirmation.company_contact_name || !confirmation.company_contact_phone) {
      return NextResponse.json({ error: "Supervisor name and phone number are required before verification." }, { status: 409 });
    }
    if (confirmation.institution_verified_at) {
      return NextResponse.json({ error: "This placement has already been verified." }, { status: 409 });
    }

    if (decision === "approve") {
      const { error: confirmationUpdateError } = await admin.from("student_placement_confirmations")
        .update({
          institution_verified_at: new Date().toISOString(),
          verified_by: auth.user.id,
          verification_comment: comment || null,
        }).eq("id", confirmation.id);
      if (confirmationUpdateError) {
        return NextResponse.json({ error: "Could not record the college verification." }, { status: 500 });
      }
      const { error: placementUpdateError } = await admin.from("placements")
        .update({ status: "active" }).eq("id", placementId);
      if (placementUpdateError) {
        return NextResponse.json({ error: "Verification was recorded, but placement status could not be updated. Contact the system administrator." }, { status: 500 });
      }
      return NextResponse.json({ ok: true, status: "active" });
    }

    const { error: commentError } = await admin.from("student_placement_confirmations")
      .update({ verification_comment: comment }).eq("id", confirmation.id);
    if (commentError) {
      return NextResponse.json({ error: "Could not save the correction request." }, { status: 500 });
    }
    const { error: rejectError } = await admin.from("placements")
      .update({ status: "rejected" }).eq("id", placementId);
    if (rejectError) {
      return NextResponse.json({ error: "Correction note was saved, but placement status could not be updated." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "rejected" });
  } catch {
    return NextResponse.json({ error: "Unable to process placement verification. Please try again." }, { status: 500 });
  }
}
