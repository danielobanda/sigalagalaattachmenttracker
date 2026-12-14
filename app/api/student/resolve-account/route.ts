import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const adminClient = () => createSupabaseClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

export async function POST() {
  try {
    const session = await createClient();
    const { data: authData, error: authError } = await session.auth.getUser();
    const user = authData?.user;
    if (authError || !user) {
      return NextResponse.json({ error: "Please sign in again to load your student account." }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return NextResponse.json({ error: "Student account verification is not configured on the server." }, { status: 503 });
    }

    const admin = adminClient();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id,username,role,is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile || profile.role !== "student" || !profile.is_active) {
      return NextResponse.json({ error: "This signed-in account is not an active student portal account." }, { status: 403 });
    }

    // First use the authoritative student-to-profile foreign-key link.
    let { data: student, error: studentError } = await admin
      .from("students")
      .select("id,profile_id,admission_number,full_name,course,department_id,email")
      .eq("profile_id", user.id)
      .maybeSingle();

    // Repair legacy accounts whose student row was never linked. Prefer the
    // institution-issued admission number stored on the portal profile.
    if (!student && !studentError) {
      const admissionMatch = await admin
        .from("students")
        .select("id,profile_id,admission_number,full_name,course,department_id,email")
        .eq("admission_number", profile.username)
        .maybeSingle();
      student = admissionMatch.data;
      studentError = admissionMatch.error;
    }

    // Older test accounts may have been created with a username that differs
    // from the admission number. In that case, use an exact email match only.
    if (!student && !studentError && user.email) {
      const emailResult = await admin
        .from("students")
        .select("id,profile_id,admission_number,full_name,course,department_id,email")
        .ilike("email", user.email)
        .maybeSingle();
      student = emailResult.data;
      studentError = emailResult.error;
    }

    if (studentError || !student) {
      return NextResponse.json({ error: "We could not match this login to a registered student record. Contact the Registrar to link your admission number." }, { status: 404 });
    }

    if (!student.profile_id && student.email && user.email && student.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      return NextResponse.json({ error: "The registered student email does not match this login. Contact the Registrar; no records were changed." }, { status: 409 });
    }

    if (student.profile_id && student.profile_id !== user.id) {
      return NextResponse.json({ error: "This student record is already linked to another portal account. Contact the Registrar." }, { status: 409 });
    }

    if (!student.profile_id) {
      const { data: linked, error: linkError } = await admin
        .from("students")
        .update({ profile_id: user.id })
        .eq("id", student.id)
        .is("profile_id", null)
        .select("id,profile_id,admission_number,full_name,course,department_id,email")
        .maybeSingle();

      if (linkError) {
        return NextResponse.json({ error: "Your student record was found but could not be linked securely. Contact the Registrar." }, { status: 500 });
      }

      if (linked) {
        student = linked;
      } else {
        // Another request may have linked it concurrently; verify ownership.
        const { data: refreshed } = await admin
          .from("students")
          .select("id,profile_id,admission_number,full_name,course,department_id,email")
          .eq("id", student.id)
          .maybeSingle();
        if (!refreshed || refreshed.profile_id !== user.id) {
          return NextResponse.json({ error: "The student record could not be linked to this account. Contact the Registrar." }, { status: 409 });
        }
        student = refreshed;
      }
    }

    return NextResponse.json({
      ok: true,
      student: {
        id: student.id,
        full_name: student.full_name,
        admission_number: student.admission_number,
        course: student.course,
        department_id: student.department_id,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Student account resolution failed", error);
    return NextResponse.json({ error: "Unable to verify your student account right now." }, { status: 500 });
  }
}
