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
      return NextResponse.json({ error: "Placement submission is not configured." }, { status: 503 });
    }

    const session = createServerClient(url, publishableKey, {
      cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
    });
    const { data: auth, error: authError } = await session.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json({ error: "Sign in before submitting an attachment placement." }, { status: 401 });
    }

    const body = await request.json();
    const company = typeof body.company === "string" ? body.company.trim() : "";
    const companyLocation = typeof body.companyLocation === "string" ? body.companyLocation.trim() : "";
    const companyPostalAddress = typeof body.companyPostalAddress === "string" ? body.companyPostalAddress.trim() : "";
    const companyTelephone = typeof body.companyTelephone === "string" ? body.companyTelephone.trim() : "";
    const companyEmail = typeof body.companyEmail === "string" ? body.companyEmail.trim().toLowerCase() : "";
    const startDate = typeof body.startDate === "string" ? body.startDate : "";

    if (company.length < 2 || company.length > 180 || companyLocation.length < 3 || companyLocation.length > 240) {
      return NextResponse.json({ error: "Enter a valid company name and physical location." }, { status: 400 });
    }
    if (companyPostalAddress.length < 3 || companyPostalAddress.length > 160 || companyTelephone.replace(/\D/g, "").length < 9 || companyTelephone.length > 32 || !/^[+0-9() .-]+$/.test(companyTelephone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail) || companyEmail.length > 180) {
      return NextResponse.json({ error: "Enter the organisation's valid postal address, telephone and email." }, { status: 400 });
    }
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(startDate) || !Number.isFinite(Date.parse(startDate + "T00:00:00Z")) || new Date(startDate + "T00:00:00Z").toISOString().slice(0,10) !== startDate) {
      return NextResponse.json({ error: "Enter a valid attachment start date." }, { status: 400 });
    }
    const [year, month, day] = startDate.split("-").map(Number);
    const targetLastDay = new Date(Date.UTC(year, month + 3, 0)).getUTCDate();
    const targetDate = Date.UTC(year, month - 1 + 3, Math.min(day, targetLastDay));
    const endDate = new Date(targetDate - 86400000).toISOString().slice(0, 10);

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("id,role,is_active").eq("id", auth.user.id).maybeSingle();
    if (profileError || !profile?.is_active || profile.role !== "student") {
      return NextResponse.json({ error: "Only an active student account can submit a placement." }, { status: 403 });
    }

    const { data: student, error: studentError } = await admin.from("students")
      .select("id,academic_year").eq("profile_id", auth.user.id).maybeSingle();
    if (studentError || !student) {
      return NextResponse.json({ error: "Your student register record could not be found. Contact the Registrar." }, { status: 404 });
    }

    const { data: existingPlacement, error: placementLookupError } = await admin.from("placements")
      .select("id,organization_id").eq("student_id", student.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (placementLookupError) {
      return NextResponse.json({ error: "Could not check your existing placement record." }, { status: 500 });
    }

    if (existingPlacement) {
      const { data: verified, error: verificationLookupError } = await admin.from("student_placement_confirmations")
        .select("id,institution_verified_at").eq("student_id", student.id)
        .eq("placement_id", existingPlacement.id).not("institution_verified_at", "is", null)
        .limit(1).maybeSingle();
      if (verificationLookupError) {
        return NextResponse.json({ error: "Could not check the placement verification status." }, { status: 500 });
      }
      if (verified) {
        return NextResponse.json({ error: "Your placement is already college-verified. Contact the Attachment Office if it needs to be changed." }, { status: 409 });
      }
    }

    const { data: matchingOrganizations, error: organizationLookupError } = await admin.from("organizations")
      .select("id").ilike("name", company).limit(1);
    if (organizationLookupError) {
      return NextResponse.json({ error: "Could not check the organisation register." }, { status: 500 });
    }
    let organizationId = matchingOrganizations?.[0]?.id as string | undefined;
    if (!organizationId) {
      const { data: organization, error: organizationError } = await admin.from("organizations")
        .insert({ name: company, physical_address: companyLocation, postal_address: companyPostalAddress, contact_phone: companyTelephone, contact_email: companyEmail })
        .select("id").single();
      if (organizationError || !organization) {
        return NextResponse.json({ error: "The organisation could not be registered. Please try again or contact the Attachment Office." }, { status: 500 });
      }
      organizationId = organization.id;
    }

    if (organizationId) {
      const { error: organizationUpdateError } = await admin.from("organizations").update({ physical_address: companyLocation, postal_address: companyPostalAddress, contact_phone: companyTelephone, contact_email: companyEmail }).eq("id", organizationId);
      if (organizationUpdateError) return NextResponse.json({ error: "Organisation contact details could not be saved." }, { status: 500 });
    }

    let placementId = existingPlacement?.id as string | undefined;
    const placementValues = {
      organization_id: organizationId,
      academic_year: student.academic_year || "2026/2027",
      start_date: startDate,
      end_date: endDate,
      status: "pending",
    };
    if (placementId) {
      const { error } = await admin.from("placements").update(placementValues).eq("id", placementId);
      if (error) return NextResponse.json({ error: "Your placement record could not be updated." }, { status: 500 });
    } else {
      const { data: placement, error } = await admin.from("placements")
        .insert({ ...placementValues, student_id: student.id }).select("id").single();
      if (error || !placement) {
        return NextResponse.json({ error: "Your placement record could not be created." }, { status: 500 });
      }
      placementId = placement.id;
    }

    const { data: existingConfirmation, error: confirmationLookupError } = await admin.from("student_placement_confirmations")
      .select("id,institution_verified_at").eq("student_id", student.id).eq("placement_id", placementId)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (confirmationLookupError || existingConfirmation?.institution_verified_at) {
      return NextResponse.json({ error: "The placement verification record could not be safely updated. Contact the Attachment Office." }, { status: 409 });
    }
    const confirmation = {
      company_contact_name: null,
      company_contact_phone: null,
      company_contact_email: companyEmail,
      verification_comment: null,
    };
    const confirmationResult = existingConfirmation
      ? await admin.from("student_placement_confirmations").update(confirmation).eq("id", existingConfirmation.id)
      : await admin.from("student_placement_confirmations").insert({
          ...confirmation,
          student_id: student.id,
          placement_id: placementId,
        });
    if (confirmationResult.error) {
      return NextResponse.json({ error: "Placement saved, but supervisor details could not be recorded. Contact the Attachment Office." }, { status: 500 });
    }

    return NextResponse.json({ ok: true, placementId, status: "pending" }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Unable to submit the attachment placement. Please try again." }, { status: 500 });
  }
}
