import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const adminClient = () => createSupabaseClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function authorize() {
  const session = await createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { response: NextResponse.json({ error: "Account provisioning is not configured on the server." }, { status: 503 }) };
  }
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("id,role,is_active").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "admin" || !profile.is_active) {
    return { response: NextResponse.json({ error: "Administrator access is required." }, { status: 403 }) };
  }
  return { user, admin };
}

export async function POST() {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;

    const { data: students, error } = await auth.admin
      .from("students")
      .select("id,admission_number,full_name,email,profile_id")
      .is("profile_id", null)
      .order("admission_number")
      .limit(500);
    if (error) return NextResponse.json({ error: "Could not load students awaiting portal accounts." }, { status: 500 });
    if (!students?.length) return NextResponse.json({ ok: true, total: 0, created: 0, failed: [], message: "All registered students already have linked portal accounts." });

    const createdRows: string[] = [];
    const failed: Array<{ admissionNumber: string; reason: string }> = [];
    for (const student of students) {
      const admissionNumber = student.admission_number?.trim() || "";
      const email = student.email?.trim().toLowerCase() || "";
      if (!admissionNumber || admissionNumber.length > 80) {
        failed.push({ admissionNumber: admissionNumber || "(missing)", reason: "A valid admission number is required." });
        continue;
      }
      if (admissionNumber.length < 6) {
        failed.push({ admissionNumber, reason: "Admission number is shorter than the minimum password length of 6. Admin must set a separate initial password." });
        continue;
      }
      if (!student.full_name?.trim() || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        failed.push({ admissionNumber, reason: "The student record needs a full name and valid email address before account provisioning." });
        continue;
      }

      const { data: existingProfile } = await auth.admin.from("profiles")
        .select("id").eq("username", admissionNumber).maybeSingle();
      if (existingProfile) {
        failed.push({ admissionNumber, reason: "This admission number is already assigned to another portal profile; manual review is required." });
        continue;
      }

      const { data: created, error: createError } = await auth.admin.auth.admin.createUser({
        email,
        password: admissionNumber,
        email_confirm: true,
        user_metadata: { username: admissionNumber, full_name: student.full_name.trim() },
      });
      if (createError || !created.user) {
        const message = createError?.message || "Supabase Auth did not return a user.";
        failed.push({
          admissionNumber,
          reason: /already.*(registered|exists|used)|email.*exists/i.test(message)
            ? "This email is already attached to an Auth account. It was not changed; manual account matching is required."
            : "Portal account could not be created: " + message,
        });
        continue;
      }

      const { data: linked, error: linkError } = await auth.admin.from("students")
        .select("profile_id").eq("id", student.id).maybeSingle();
      if (linkError || linked?.profile_id !== created.user.id) {
        await auth.admin.auth.admin.deleteUser(created.user.id);
        failed.push({ admissionNumber, reason: "Account was created but could not be linked to the original student record; the incomplete Auth account was rolled back." });
        continue;
      }
      createdRows.push(admissionNumber);
    }

    if (createdRows.length) {
      await auth.admin.from("audit_logs").insert({
        actor_id: auth.user.id,
        action: "existing_student_accounts_provisioned",
        entity_table: "students",
        metadata: { created_count: createdRows.length, failed_count: failed.length },
      });
    }
    return NextResponse.json({
      ok: failed.length === 0,
      total: students.length,
      created: createdRows.length,
      createdAdmissions: createdRows,
      failed,
      message: createdRows.length + " existing student portal account(s) created and linked. Students use their admission number as both username and initial password. Password changes remain optional.",
    }, { status: failed.length ? 207 : 201 });
  } catch {
    return NextResponse.json({ error: "Unable to provision existing student accounts right now." }, { status: 500 });
  }
}
