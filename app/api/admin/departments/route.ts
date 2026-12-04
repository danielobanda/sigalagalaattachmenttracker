import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const adminClient = () => createSupabaseClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

async function authorize() {
  const session = await createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { response: NextResponse.json({ error: "Department management is not configured on the server." }, { status: 503 }) };
  }
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("id,role,is_active").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "admin" || !profile.is_active) {
    return { response: NextResponse.json({ error: "Administrator access is required." }, { status: 403 }) };
  }
  return { user, admin };
}

const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";

export async function GET() {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const [departments, profiles, students] = await Promise.all([
      auth.admin.from("departments").select("id,name,code,created_at").order("name"),
      auth.admin.from("profiles").select("department_id"),
      auth.admin.from("students").select("department_id"),
    ]);
    if (departments.error || profiles.error || students.error) {
      return NextResponse.json({ error: "Unable to load department records." }, { status: 500 });
    }
    const userCounts = new Map<string, number>();
    const studentCounts = new Map<string, number>();
    for (const row of profiles.data || []) if (row.department_id) userCounts.set(row.department_id, (userCounts.get(row.department_id) || 0) + 1);
    for (const row of students.data || []) if (row.department_id) studentCounts.set(row.department_id, (studentCounts.get(row.department_id) || 0) + 1);
    return NextResponse.json({
      departments: (departments.data || []).map(d => ({
        ...d,
        staffCount: userCounts.get(d.id) || 0,
        studentCount: studentCounts.get(d.id) || 0,
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load department records." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const body = await request.json();
    const name = clean(body?.name);
    const code = clean(body?.code) || null;
    if (name.length < 2 || name.length > 160 || (code && code.length > 24)) {
      return NextResponse.json({ error: "Enter a department name (2–160 characters) and an optional code (up to 24 characters)." }, { status: 400 });
    }
    const { data: duplicate } = await auth.admin.from("departments").select("id").ilike("name", name).maybeSingle();
    if (duplicate) return NextResponse.json({ error: "A department with that name already exists." }, { status: 409 });
    const { data, error } = await auth.admin.from("departments").insert({ name, code }).select("id,name,code,created_at").single();
    if (error || !data) return NextResponse.json({ error: "Department could not be created." }, { status: 400 });
    await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "department_created", entity_table: "departments", entity_id: data.id, metadata: { name, code } });
    return NextResponse.json({ department: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to create department." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const body = await request.json();
    const id = clean(body?.id);
    const name = clean(body?.name);
    const code = clean(body?.code) || null;
    if (!id || name.length < 2 || name.length > 160 || (code && code.length > 24)) {
      return NextResponse.json({ error: "A department and valid name are required." }, { status: 400 });
    }
    const { data: duplicate } = await auth.admin.from("departments").select("id").ilike("name", name).neq("id", id).maybeSingle();
    if (duplicate) return NextResponse.json({ error: "Another department already uses that name." }, { status: 409 });
    const { data, error } = await auth.admin.from("departments").update({ name, code }).eq("id", id).select("id,name,code,created_at").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "Department could not be updated." }, { status: 400 });
    await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "department_updated", entity_table: "departments", entity_id: id, metadata: { name, code } });
    return NextResponse.json({ department: data });
  } catch {
    return NextResponse.json({ error: "Unable to update department." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "A department ID is required." }, { status: 400 });
    const [staff, students] = await Promise.all([
      auth.admin.from("profiles").select("id", { count: "exact", head: true }).eq("department_id", id),
      auth.admin.from("students").select("id", { count: "exact", head: true }).eq("department_id", id),
    ]);
    if (staff.error || students.error) return NextResponse.json({ error: "Unable to verify department usage." }, { status: 500 });
    if ((staff.count || 0) + (students.count || 0) > 0) {
      return NextResponse.json({ error: "This department is already assigned to staff or students. Reassign those records before deleting it." }, { status: 409 });
    }
    const { data: department } = await auth.admin.from("departments").select("id,name").eq("id", id).maybeSingle();
    if (!department) return NextResponse.json({ error: "Department not found." }, { status: 404 });
    const { error } = await auth.admin.from("departments").delete().eq("id", id);
    if (error) return NextResponse.json({ error: "Department could not be deleted." }, { status: 400 });
    await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "department_deleted", entity_table: "departments", entity_id: id, metadata: { name: department.name } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to delete department." }, { status: 500 });
  }
}
