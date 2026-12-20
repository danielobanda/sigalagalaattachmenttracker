import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const projectUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;
const adminClient = () => createSupabaseClient(projectUrl(), serviceKey(), { auth: { autoRefreshToken: false, persistSession: false } });

async function authorize() {
  const session = await createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { response: NextResponse.json({ error: "Account management is not configured on the server." }, { status: 503 }) };
  }
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("id,role,is_active").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "admin" || !profile.is_active) {
    return { response: NextResponse.json({ error: "Administrator access is required." }, { status: 403 }) };
  }
  return { user, admin };
}

export async function GET() {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const [profiles, students, departments] = await Promise.all([
      auth.admin.from("profiles").select("id,username,full_name,role,department_id,phone,is_active,contact_email,created_at").order("created_at", { ascending: false }),
      auth.admin.from("students").select("id,admission_number,full_name,department_id,course,academic_year,phone,email,profile_id,created_at").order("created_at", { ascending: false }),
      auth.admin.from("departments").select("id,name,code").order("name"),
    ]);
    const failure = profiles.error || students.error || departments.error;
    if (failure) return NextResponse.json({ error: "Unable to load account records." }, { status: 500 });
    return NextResponse.json({ users: profiles.data, students: students.data, departments: departments.data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load account records." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const body = await request.json();
    const kind = body?.kind;
    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const departmentId = typeof body?.departmentId === "string" && body.departmentId ? body.departmentId : null;
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const initialPassword = typeof body?.initialPassword === "string" ? body.initialPassword : "";
    const password = username.length >= 6 ? username : initialPassword;
    if (!fullName || !username || username.length > 80) {
      return NextResponse.json({ error: "Enter a full name and a valid admission or employee number." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "This identifier is shorter than 6 characters. Enter an initial password of at least 6 characters; the official identifier will remain unchanged as the username." }, { status: 400 });
    }
    const { data: existing } = await auth.admin.from("profiles").select("id").eq("username", username).maybeSingle();
    const { data: existingStudent } = await auth.admin.from("students").select("id,profile_id").eq("admission_number", username).maybeSingle();
    if (existing || (existingStudent && existingStudent.profile_id)) return NextResponse.json({ error: "That username or admission number already has a portal account." }, { status: 409 });

    if (kind === "student") {
      const course = typeof body?.course === "string" ? body.course.trim() : "";
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !course) {
        return NextResponse.json({ error: "Student pre-registration requires a valid email address and course." }, { status: 400 });
      }
      const studentValues = {
        admission_number: username, full_name: fullName, email, course,
        department_id: departmentId, phone: phone || null,
        academic_year: typeof body?.academicYear === "string" ? body.academicYear.trim() : "2026/2027",
      };
      const studentQuery = existingStudent
        ? auth.admin.from("students").update(studentValues).eq("id", existingStudent.id).is("profile_id", null)
        : auth.admin.from("students").insert(studentValues);
      const { data: student, error: studentError } = await studentQuery
        .select("id,admission_number,full_name,email,course,department_id,profile_id").single();
      if (studentError || !student) return NextResponse.json({ error: studentError?.code === "23505" ? "That admission number is already registered." : "Student account could not be prepared." }, { status: 400 });

      // The database auth trigger verifies that this admission number and email
      // match the institution-created student record, then links the profile.
      const { data: created, error: createError } = await auth.admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { username, full_name: fullName },
      });
      if (createError || !created.user) {
        if (!existingStudent) await auth.admin.from("students").delete().eq("id", student.id);
        const message = createError?.message || "Supabase Auth did not return a user.";
        return NextResponse.json({ error: /email.*already.*(registered|exists|used)|user.*already.*exists/i.test(message)
          ? "This email is already registered in Supabase Auth. Recover that account or use the correct existing account."
          : "Student account creation failed: " + message }, { status: 400 });
      }

      const { data: linkedStudent, error: linkError } = await auth.admin.from("students")
        .select("id,admission_number,full_name,email,course,department_id,profile_id")
        .eq("id", student.id).single();
      if (linkError || linkedStudent?.profile_id !== created.user.id) {
        await auth.admin.auth.admin.deleteUser(created.user.id);
        if (!existingStudent) await auth.admin.from("students").delete().eq("id", student.id);
        return NextResponse.json({ error: "Student account could not be linked to the register; the incomplete account was rolled back." }, { status: 500 });
      }
      await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "student_account_created", entity_table: "students", entity_id: student.id, metadata: { admission_number: username } });
      return NextResponse.json({ ok: true, student: linkedStudent, message: username.length >= 6 ? "Student account created. Use the admission number as both username and initial password. Changing the password is optional." : "Student account created. Use the admission number as your username and the initial password you provided. Changing the password is optional." }, { status: 201 });
    }

    const allowedRoles = ["hod", "dilo", "ilo"];
    const role = typeof body?.role === "string" ? body.role : "";
    if (kind !== "staff" || !allowedRoles.includes(role)) {
      return NextResponse.json({ error: "Only Lecturer / HOD, Departmental Industrial Liaison Officer (DILO) and Attachment Office (ILO) staff accounts can be created here. DILO accounts require a department. Workplace supervisors use the placement QR approval process and must not have portal accounts." }, { status: 400 });
    }
    if (role === "dilo" && !departmentId) {\n      return NextResponse.json({ error: "A DILO account must be assigned to a department." }, { status: 400 });\n    }\n    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "A valid staff email address is required." }, { status: 400 });
    }
    const { data: duplicateEmail } = await auth.admin.from("profiles").select("id").eq("contact_email", email).maybeSingle();
    if (duplicateEmail) return NextResponse.json({ error: "That email is already linked to a portal account." }, { status: 409 });

    // The Auth trigger cannot rely on app_metadata during createUser. Reserve
    // a one-time token server-side so only this authorized admin request can
    // provision the selected staff role.
    const bootstrapToken = randomBytes(32).toString("base64url");
    const { error: reservationError } = await auth.admin.rpc("reserve_staff_account_bootstrap", {
      p_email: email, p_token: bootstrapToken, p_role: role,
    });
    if (reservationError) {
      console.error("Staff bootstrap reservation failed", reservationError);
      return NextResponse.json({ error: "Staff provisioning is not ready on the database. Please contact the system administrator." }, { status: 503 });
    }

    const { data: created, error: createError } = await auth.admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { username, full_name: fullName, staff_bootstrap_token: bootstrapToken },
    });
    if (createError || !created.user) {
      const message = createError?.message || "Supabase Auth did not return a user.";
      console.error("Staff Auth user creation failed", { code: createError?.code, message });
      if (createError?.code === "email_exists" || /email.*already.*(registered|exists|used)|user.*already.*exists/i.test(message)) {
        return NextResponse.json({ error: "This email address is already registered in Supabase Auth. Use a different official email or recover the existing account." }, { status: 409 });
      }
      return NextResponse.json({ error: "Staff account creation failed: " + message }, { status: 400 });
    }

    // Set trusted role metadata only after Auth creation and remove the
    // one-time handoff token from user-editable metadata.
    const { error: metadataError } = await auth.admin.auth.admin.updateUserById(created.user.id, {
      app_metadata: { portal_role: role },
      user_metadata: { username, full_name: fullName },
    });
    if (metadataError) {
      console.error("Staff Auth metadata finalization failed", metadataError);
      await auth.admin.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: "The staff account could not be secured after creation; the incomplete account was rolled back." }, { status: 500 });
    }

    const { data: savedProfile, error: profileError } = await auth.admin.from("profiles").update({
      username, full_name: fullName, contact_email: email, phone: phone || null,
      department_id: departmentId, is_active: true,
    }).eq("id", created.user.id).select("id").maybeSingle();
    if (profileError || !savedProfile) {
      console.error("Staff profile finalization failed", profileError);
      await auth.admin.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: "The staff profile could not be completed; the incomplete Auth account was rolled back." }, { status: 500 });
    }

    await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "staff_account_created", entity_table: "profiles", entity_id: created.user.id, metadata: { username, role } });
    return NextResponse.json({ ok: true, user: { id: created.user.id, username, full_name: fullName, role, contact_email: email }, message: username.length >= 6 ? "Staff account created. Use the employee number as both username and initial password. Changing the password is optional." : "Staff account created. Use the employee number as your username and the initial password you provided. Changing the password is optional." }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to create this account right now." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const body = await request.json();
    const targetId = typeof body?.userId === "string" ? body.userId : "";
    const isActive = body?.isActive;
    if (!targetId || typeof isActive !== "boolean") return NextResponse.json({ error: "A user and active status are required." }, { status: 400 });
    if (targetId === auth.user.id && !isActive) return NextResponse.json({ error: "You cannot deactivate your own administrator account." }, { status: 400 });
    const { data: target } = await auth.admin.from("profiles").select("id,role,is_active").eq("id", targetId).maybeSingle();
    if (!target) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (target.role === "admin" && !isActive) {
      const { count } = await auth.admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("is_active", true);
      if ((count || 0) <= 1) return NextResponse.json({ error: "The last active administrator cannot be deactivated." }, { status: 400 });
    }
    const { error } = await auth.admin.from("profiles").update({ is_active: isActive }).eq("id", targetId);
    if (error) return NextResponse.json({ error: "Account status could not be updated." }, { status: 500 });
    await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: isActive ? "account_activated" : "account_deactivated", entity_table: "profiles", entity_id: targetId });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to update account status." }, { status: 500 });
  }
}
